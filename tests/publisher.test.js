import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createPublisher, signSession} from '../server/publisher.js';

const env={SITE_ORIGIN:'https://codefiring.github.io',PUBLIC_URL:'https://publish.example.com',GITHUB_CLIENT_ID:'test-client',GITHUB_CLIENT_SECRET:'test-secret',GITHUB_WRITE_TOKEN:'test-write-token',SESSION_SECRET:randomBytes(32).toString('base64'),GITHUB_OWNER_ID:'25953563',GITHUB_REPOSITORY:'Codefiring/codefiring.github.io',GITHUB_BRANCH:'master'};
const original={profile:{name:'Owner',cv:{name:'Codefiring'}},projects:[{name:'Project',description:'Preserve me',tags:[]}],conversations:[]};
const conversation={id:'test-1',title:'标题',summary:'摘要',date:'2026-12-30',tags:['安全'],markdown:'## 正文\n\nHello'};
const file=content=>({type:'file',encoding:'base64',sha:'abc123',size:JSON.stringify(content).length,content:Buffer.from(JSON.stringify(content)).toString('base64')});
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
async function req(path,body,options={}){
 const token=options.token===undefined?await signSession(env,{sub:env.GITHUB_OWNER_ID,login:'Codefiring'}):options.token;
 return new Request(env.PUBLIC_URL+path,{method:body?'POST':'GET',headers:{Origin:env.SITE_ORIGIN,...(token?{Authorization:`Bearer ${token}`} : {}),...(body?{'Content-Type':'application/json'}:{}),...options.headers},...(body?{body:JSON.stringify(body)}:{})});
}
test('rejects missing, expired and non-owner sessions before contacting GitHub',async()=>{
 let calls=0;const handler=createPublisher(env,async()=>{calls++;throw Error('unexpected');});
 assert.equal((await handler(await req('/api/content',null,{token:null}))).status,401);
 const expired=await signSession(env,{sub:env.GITHUB_OWNER_ID},'session','-1s');
 assert.equal((await handler(await req('/api/content',null,{token:expired}))).status,401);
 const other=await signSession(env,{sub:'1'});
 assert.equal((await handler(await req('/api/content',null,{token:other}))).status,403);
 assert.equal((await handler(await req('/api/content',null,{headers:{Origin:'https://evil.example'}}))).status,403);
 assert.equal(calls,0);
});
test('publishes only a conversation, preserving latest CV/projects/unrelated conversations',async()=>{
 const another={...conversation,id:'other',title:'Remote change'};let saved;
 const handler=createPublisher(env,async(url,options)=>{
  assert.equal(options.headers.Authorization,'Bearer test-write-token');
  assert.ok(url.startsWith('https://api.github.com/repos/Codefiring/codefiring.github.io/contents/data/content.json'));
  if(options.method==='PUT'){saved=JSON.parse(options.body);return reply({commit:{sha:'newcommit',html_url:'https://github.com/Codefiring/codefiring.github.io/commit/newcommit'}},201);}
  return reply(file({...original,conversations:[another]}));
 });
 const response=await handler(await req('/api/publish',{conversation,base:null,profile:{name:'Overwrite attempt'},repository:'other/repo'}));
 assert.equal(response.status,200);assert.equal(saved.branch,'master');assert.equal(saved.sha,'abc123');
 const content=JSON.parse(Buffer.from(saved.content,'base64').toString('utf8'));
 assert.deepEqual(content.profile,original.profile);assert.deepEqual(content.projects,original.projects);assert.equal(content.conversations.length,2);assert.equal(content.conversations[0].title,'标题');
 assert.equal(response.headers.get('access-control-allow-origin'),env.SITE_ORIGIN);
 assert.equal(response.headers.get('cache-control'),'no-store');
});
test('same-conversation conflicts are rejected; identical retries produce no write',async()=>{
 let writes=0;
 const latest={...original,conversations:[{...conversation,markdown:'Remote update'}]};
 const handler=createPublisher(env,async(url,o)=>{if(o.method==='PUT')writes++;return reply(file(latest));});
 const conflict=await handler(await req('/api/publish',{conversation,base:null}));assert.equal(conflict.status,409);
 const repeat=await handler(await req('/api/publish',{conversation:latest.conversations[0],base:null}));assert.equal((await repeat.json()).unchanged,true);assert.equal(writes,0);
});
test('file SHA races re-read and merge unrelated changes; failures do not claim success',async()=>{
 let reads=0,writes=0,saved;
 const handler=createPublisher(env,async(url,o)=>{
  if(o.method==='PUT'){writes++;if(writes===1)return reply({},409);saved=JSON.parse(Buffer.from(JSON.parse(o.body).content,'base64').toString());return reply({commit:{sha:'final',html_url:'https://github.com/example/commit/final'}});}
  reads++;return reply(file({...original,conversations:reads===1?[]:[{...conversation,id:'concurrent'}]}));
 });
 assert.equal((await handler(await req('/api/publish',{conversation,base:null}))).status,200);
 assert.equal(reads,2);assert.equal(saved.conversations.length,2);
 const failing=createPublisher(env,async(url,o)=>o.method==='PUT'?reply({},403):reply(file(original)));
 assert.equal((await failing(await req('/api/publish',{conversation,base:null}))).status,502);
});
test('validates payload, base version and real calendar date',async()=>{
 let calls=0;const handler=createPublisher(env,async()=>{calls++;return reply(file(original));});
 for(const body of [{conversation},{conversation:{...conversation,date:'2026-02-30'},base:null},{conversation:{...conversation,markdown:'x'.repeat(250001)},base:null}])assert.equal((await handler(await req('/api/publish',body))).status,400);
 assert.equal(calls,0);
});
test('OAuth state, PKCE and immutable owner ID; no upstream token in callback',async()=>{
 let upstream=0;
 const handler=createPublisher(env,async(url,options)=>{
  upstream++;
  if(url.endsWith('/access_token')){assert.ok(JSON.parse(options.body).code_verifier);return reply({access_token:'oauth-identity-only-secret'});}
  return reply({id:25953563,login:'Codefiring'});
 });
 const nonce='a'.repeat(64);
 const start=await handler(new Request(`${env.PUBLIC_URL}/auth/start?nonce=${nonce}`));
 assert.equal(start.status,302);const authURL=new URL(start.headers.get('location'));assert.equal(authURL.searchParams.get('code_challenge_method'),'S256');assert.equal(authURL.searchParams.get('scope'),'');
 const cookie=start.headers.get('set-cookie').split(';')[0];assert.ok(start.headers.get('set-cookie').includes('HttpOnly; Secure; SameSite=Lax'));
 const bad=await handler(new Request(`${env.PUBLIC_URL}/auth/callback?state=wrong&code=test`,{headers:{Cookie:cookie}}));assert.match(await bad.text(),/登录校验失败/);assert.equal(upstream,0);
 const good=await handler(new Request(`${env.PUBLIC_URL}/auth/callback?state=${authURL.searchParams.get('state')}&code=test`,{headers:{Cookie:cookie}}));const html=await good.text();assert.match(html,/publisher-auth/);assert.match(html,/"token"/);assert.doesNotMatch(html,/oauth-identity-only-secret|test-write-token|test-secret/);assert.ok(good.headers.get('content-security-policy').includes("default-src 'none'"));
 const deny=createPublisher(env,async(url)=>url.endsWith('/access_token')?reply({access_token:'identity'}):reply({id:1,login:'someone-else'}));
 const denied=await deny(new Request(`${env.PUBLIC_URL}/auth/callback?state=${authURL.searchParams.get('state')}&code=other`,{headers:{Cookie:cookie}}));assert.match(await denied.text(),/只允许站点所有者/);
});
test('supports HTTPS reverse-proxy path prefix in OAuth redirect',async()=>{
 const nested={...env,PUBLIC_URL:'https://www.cyberic.top/publisher'};
 const handler=createPublisher(nested,async()=>{throw Error('No network needed');});
 const response=await handler(new Request(nested.PUBLIC_URL+'/auth/start?nonce='+'b'.repeat(64)));
 assert.equal(response.status,302);
 assert.equal(new URL(response.headers.get('location')).searchParams.get('redirect_uri'),nested.PUBLIC_URL+'/auth/callback');
});
