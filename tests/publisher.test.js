import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup } from 'node:sqlite';
import { openStore, setPassword, tokenHash } from '../server/store.js';
import { createPublisher } from '../server/publisher.js';
const origin='https://codefiring.github.io';
const password='Only-for-tests-password-123';
const conversation={id:'test/one',title:'标题',summary:'摘要',date:'2026-12-30',tags:['安全'],markdown:'## 正文'};
const request=(path,body,token,headers={})=>new Request('https://example.test'+path,{method:body?'POST':'GET',headers:{Origin:origin,...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`} : {}),...headers},...(body?{body:JSON.stringify(body)}:{})});
async function setup(path=':memory:'){
 const db=openStore(path);await setPassword(db,'admin',password);const handler=createPublisher({SITE_ORIGIN:origin},db);
 const login=await handler(request('/api/login',{username:'admin',password}));assert.equal(login.status,200);const {token}=await login.json();return {db,handler,token};
}
test('public reading, authenticated writes, origin restriction and logout revocation',async()=>{
 const {db,handler,token}=await setup();
 assert.equal((await handler(request('/api/conversations'))).status,200);
 assert.equal((await handler(request('/api/conversations',{conversation,baseVersion:null}))).status,401);
 assert.equal((await handler(request('/api/conversations',{conversation,baseVersion:null},token,{Origin:'https://evil.example'}))).status,403);
 const response=await handler(request('/api/conversations',{conversation,baseVersion:null},token));assert.equal(response.status,200);
 assert.equal(response.headers.get('access-control-allow-origin'),origin);
 const publicResult=await handler(request('/api/conversations'));assert.equal((await publicResult.json()).conversations[0].title,'标题');
 assert.equal((await handler(request('/api/conversations/test%2Fone'))).status,200);
 await handler(request('/api/logout',{},token));
 assert.equal((await handler(request('/api/conversations',{conversation,baseVersion:null},token))).status,401);db.close();
});
test('SQLite persistence and online backup retain conversations after restart',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'cv-db-'));const path=join(directory,'site.sqlite');const snapshot=join(directory,'backup.sqlite');
 try{
  const {db,handler,token}=await setup(path);await handler(request('/api/conversations',{conversation,baseVersion:null},token));await backup(db,snapshot);db.close();
  for(const file of [path,snapshot]){const reopened=openStore(file);const read=await createPublisher({SITE_ORIGIN:origin},reopened)(request('/api/conversations'));assert.equal((await read.json()).conversations[0].markdown,conversation.markdown);reopened.close();}
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('update conflicts, idempotent retry, safe delete and revision history',async()=>{
 const {db,handler,token}=await setup();const call=(body)=>handler(request('/api/conversations',body,token));
 const first=(await(await call({conversation,baseVersion:null})).json()).conversation;
 const repeat=(await(await call({conversation,baseVersion:null})).json()).conversation;assert.equal(repeat.version,first.version);
 const modified={...conversation,markdown:'new'};
 assert.equal((await call({conversation:modified,baseVersion:null})).status,409);
 const updated=(await(await call({conversation:modified,baseVersion:first.version})).json()).conversation;
 assert.ok(updated.version>first.version);
 assert.equal((await handler(request('/api/conversations/delete',{id:first.id,baseVersion:first.version},token))).status,409);
 assert.equal((await handler(request('/api/conversations/delete',{id:first.id,baseVersion:updated.version},token))).status,200);
 assert.equal((await handler(request('/api/conversations/test%2Fone'))).status,404);
 assert.equal(db.prepare('SELECT count(*) AS n FROM revisions').get().n,3);db.close();
});
test('password change invalidates all sessions; only hashes stored',async()=>{
 const {db,handler,token}=await setup();
 assert.equal(db.prepare('SELECT hash FROM sessions').get().hash,tokenHash(token));
 assert.notEqual(db.prepare('SELECT hash FROM admin').get().hash,password);
 const changed=await handler(request('/api/password',{currentPassword:password,newPassword:'Replacement-password-123'},token));assert.equal(changed.status,200);
 assert.equal((await handler(request('/api/export',null,token))).status,401);
 assert.equal((await handler(request('/api/login',{username:'admin',password}))).status,401);
 assert.equal((await handler(request('/api/login',{username:'admin',password:'Replacement-password-123'}))).status,200);db.close();
});
test('login throttling, expiry and payload validation',async()=>{
 const {db,handler,token}=await setup();
 for(const body of [{conversation},{conversation:{...conversation,date:'2026-02-30'},baseVersion:null},{conversation:{...conversation,markdown:'x'.repeat(250001)},baseVersion:null}])assert.equal((await handler(request('/api/conversations',body,token))).status,400);
 db.prepare('UPDATE sessions SET expires=0').run();assert.equal((await handler(request('/api/export',null,token))).status,401);
 db.prepare('INSERT INTO attempts VALUES(?,?,?)').run('ip:blocked',10,Date.now()+900000);
 assert.equal((await handler(request('/api/login',{username:'admin',password},null,{'x-real-ip':'blocked'}))).status,429);db.close();
});
test('backup export requires login; public endpoint never includes credentials or history',async()=>{
 const {db,handler,token}=await setup();await handler(request('/api/conversations',{conversation,baseVersion:null},token));
 assert.equal((await handler(request('/api/export'))).status,401);
 const exported=await(await handler(request('/api/export',null,token))).json();assert.equal(exported.format,'codefiring-conversations-v1');assert.equal(exported.conversations.length,1);
 const body=await(await handler(request('/api/conversations'))).text();assert.doesNotMatch(body,/hash|salt|sessions|revisions/);db.close();
});
