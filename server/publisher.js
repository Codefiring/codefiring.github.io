import { SignJWT, jwtVerify } from 'jose';
import { validateContent, mergeConversation } from '../content.js';

const FILE_PATH = 'data/content.json';
const MAX_BODY = 1_000_000;
const MAX_CONTENT = 900_000;
const encoder = new TextEncoder();
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const json = (value, status = 200) => new Response(JSON.stringify(value), {status, headers:{'Content-Type':'application/json; charset=utf-8'}});
function base64(text) { return Buffer.from(text, 'utf8').toString('base64'); }
function random() { return crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', ''); }
function scriptJSON(value) { return JSON.stringify(value).replace(/</g, '\\u003c'); }

export function validateEnvironment(env) {
  for (const name of ['SITE_ORIGIN','PUBLIC_URL','GITHUB_CLIENT_ID','GITHUB_CLIENT_SECRET','GITHUB_WRITE_TOKEN','SESSION_SECRET','GITHUB_OWNER_ID','GITHUB_REPOSITORY','GITHUB_BRANCH']) {
    if (!env[name]) throw new Error(`Missing server environment variable: ${name}`);
  }
  for (const field of ['SITE_ORIGIN','PUBLIC_URL']) {
    const u = new URL(env[field]);
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || (field === 'SITE_ORIGIN' ? u.origin !== env[field] : env[field].endsWith('/'))) throw new Error(`${field} must be an HTTPS URL without credentials, query, fragment, or a trailing slash.`);
  }
  if (!/^\d+$/.test(env.GITHUB_OWNER_ID)) throw new Error('GITHUB_OWNER_ID must be a numeric GitHub account ID.');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(env.GITHUB_REPOSITORY)) throw new Error('Invalid GITHUB_REPOSITORY.');
  if (!/^[A-Za-z0-9+/]{43}=$/.test(env.SESSION_SECRET) || Buffer.from(env.SESSION_SECRET,'base64').length !== 32) throw new Error('SESSION_SECRET must be a base64-encoded random 32-byte secret.');
}
export async function signSession(env, claims, kind = 'session', lifetime = '1h') {
  return new SignJWT({...claims, kind}).setProtectedHeader({alg:'HS256'}).setIssuedAt()
    .setIssuer(env.PUBLIC_URL).setAudience(env.SITE_ORIGIN).setExpirationTime(lifetime)
    .sign(Buffer.from(env.SESSION_SECRET,'base64'));
}
async function verifySession(token, env, kind) {
  try {
    const {payload} = await jwtVerify(token, Buffer.from(env.SESSION_SECRET,'base64'), {
      algorithms:['HS256'], issuer:env.PUBLIC_URL, audience:env.SITE_ORIGIN,
      requiredClaims:['exp','iat','kind'], maxTokenAge: kind === 'oauth' ? '10m' : '1h'
    });
    if (payload.kind !== kind) fail(401,'登录已失效，请重新登录。');
    return payload;
  } catch { fail(401,'登录已失效，请重新登录。'); }
}
export function normalizeConversation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400,'对话格式不正确。');
  const limits = {id:160,title:160,summary:300,date:10,markdown:250000};
  const result = {};
  for (const [field,limit] of Object.entries(limits)) {
    if (typeof value[field] !== 'string' || value[field].length > limit) fail(400,`对话字段 ${field} 缺失或过长。`);
    result[field] = value[field];
  }
  if (!result.id.trim() || !result.title.trim() || !result.markdown.trim()) fail(400,'请填写标题和正文。');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result.date) || Number.isNaN(Date.parse(result.date)) || new Date(result.date).toISOString().slice(0,10) !== result.date) fail(400,'日期不正确。');
  if (!Array.isArray(value.tags) || value.tags.length > 20 || value.tags.some(t => typeof t !== 'string' || t.length > 60)) fail(400,'标签最多 20 个，每个不超过 60 个字符。');
  result.tags = [...value.tags];
  return result;
}
function equal(a,b) {
  if (a == null || b == null) return a == null && b == null;
  return JSON.stringify(normalizeConversation(a)) === JSON.stringify(normalizeConversation(b));
}
async function requestJSON(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) fail(415,'需要 JSON 格式。');
  if (Number(request.headers.get('content-length')) > MAX_BODY) fail(413,'对话内容过大。');
  const reader = request.body?.getReader();
  if (!reader) fail(400,'请求内容为空。');
  const chunks=[];let size=0;
  while (true) {
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();fail(413,'对话内容过大。');}
    chunks.push(value);
  }
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  try{return JSON.parse(new TextDecoder().decode(bytes));}catch{fail(400,'JSON 格式错误。');}
}
function oauthCookie(value, clear=false) {
  return `__Host-publisher_oauth=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${clear?0:600}`;
}
function callbackHTML(env, message) {
  const nonce=random();
  const body=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>GitHub 登录</title><body><p id="result">登录处理完成，请返回网站。</p><script nonce="${nonce}">
const message=${scriptJSON(message)};
document.getElementById('result').textContent=message.error||'登录成功，请返回网站。';
if(window.opener){window.opener.postMessage(message,${scriptJSON(env.SITE_ORIGIN)});if(!message.error)window.close();}
</script></body></html>`;
  return new Response(body,{headers:{'Content-Type':'text/html; charset=utf-8','Set-Cookie':oauthCookie('',true),
    'Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'`}});
}
export function createPublisher(env, fetcher = fetch) {
  validateEnvironment(env);
  const contentsURL=`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/contents/${FILE_PATH}`;
  async function github(path, options = {}, token = env.GITHUB_WRITE_TOKEN) {
    const response=await fetcher(path,{...options,signal:AbortSignal.timeout(20000),headers:{
      'Accept':'application/vnd.github+json','Authorization':`Bearer ${token}`,
      'User-Agent':'codefiring-publisher','X-GitHub-Api-Version':'2022-11-28',
      ...(options.body?{'Content-Type':'application/json'}:{}),...options.headers
    }});
    return response;
  }
  async function readContent() {
    const response=await github(`${contentsURL}?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`);
    if(!response.ok) fail(502,'无法读取网站内容，请检查服务器的仓库权限、分支和 data/content.json。');
    const file=await response.json();
    if(file.type!=='file'||file.encoding!=='base64'||!file.sha||file.size>MAX_CONTENT)fail(422,'内容文件不存在或超过 900 KB，需要先整理归档。');
    try{return {sha:file.sha,content:validateContent(JSON.parse(Buffer.from(file.content,'base64').toString('utf8')))};}
    catch{fail(422,'仓库中的内容文件格式不正确，请先修复 data/content.json。');}
  }
  async function publish(body) {
    const conversation=normalizeConversation(body.conversation);
    if (!Object.hasOwn(body,'base')) fail(400,'缺少原始对话版本，请重新载入后再发布。');
    const base=body.base===null?null:normalizeConversation(body.base);
    if(base&&base.id!==conversation.id)fail(400,'原始对话 ID 不匹配。');
    for(let attempt=0;attempt<3;attempt++) {
      const latest=await readContent();
      const current=latest.content.conversations.find(c=>c.id===conversation.id)||null;
      // Retrying a successful request must not produce duplicate commits.
      if(equal(current,conversation))return {unchanged:true,conversation};
      if(!equal(current,base))fail(409,'这篇对话已在其他地方修改。草稿已保留，请下载备份，再重新登录载入最新版本后合并。');
      const next=mergeConversation(latest.content,conversation);
      const content=JSON.stringify(next,null,2)+'\n';
      if(encoder.encode(content).length>MAX_CONTENT)fail(413,'网站内容合计超过 900 KB，请先归档较早的对话。');
      const response=await github(contentsURL,{method:'PUT',body:JSON.stringify({
        message:`Publish conversation: ${conversation.title.replace(/[\r\n]/g,' ')}`,
        content:base64(content),sha:latest.sha,branch:env.GITHUB_BRANCH
      })});
      if(response.status===409)continue;
      if(!response.ok)fail(502,'GitHub 未接受提交，请检查写入凭据是否过期、分支保护或仓库权限。草稿已保留。');
      const result=await response.json();
      return {conversation,commit:result.commit.sha,commitUrl:result.commit.html_url};
    }
    fail(409,'仓库正在被其他操作更新，请稍后重试。草稿已保留。');
  }
  async function handle(request) {
    let path=new URL(request.url).pathname;
    const prefix=new URL(env.PUBLIC_URL).pathname.replace(/\/$/,'');
    if(prefix&&path.startsWith(prefix+'/'))path=path.slice(prefix.length);
    if(path==='/health'&&request.method==='GET')return json({ok:true});
    if(path==='/auth/start'&&request.method==='GET') {
      const nonce=new URL(request.url).searchParams.get('nonce');
      if(!/^[a-f0-9]{64}$/.test(nonce||''))fail(400,'登录请求不正确。');
      const state=random(),verifier=random();
      const challenge=Buffer.from(await crypto.subtle.digest('SHA-256',encoder.encode(verifier))).toString('base64url');
      const cookie=await signSession(env,{nonce,state,verifier},'oauth','10m');
      const target=new URL('https://github.com/login/oauth/authorize');
      target.search=new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,redirect_uri:`${env.PUBLIC_URL}/auth/callback`,
        scope:'',state,code_challenge:challenge,code_challenge_method:'S256'});
      return new Response(null,{status:302,headers:{Location:target.href,'Set-Cookie':oauthCookie(cookie)}});
    }
    if(path==='/auth/callback'&&request.method==='GET') {
      let nonce;
      try {
        const params=new URL(request.url).searchParams;
        const cookie=request.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('__Host-publisher_oauth='))?.split('=')[1];
        const auth=await verifySession(cookie,env,'oauth');nonce=auth.nonce;
        if(!params.get('state')||params.get('state')!==auth.state)fail(401,'登录校验失败，请重新登录。');
        if(params.has('error')||!params.get('code'))fail(401,'未完成 GitHub 授权，请重新登录。');
        const response=await fetcher('https://github.com/login/oauth/access_token',{method:'POST',signal:AbortSignal.timeout(20000),headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,code:params.get('code'),redirect_uri:`${env.PUBLIC_URL}/auth/callback`,code_verifier:auth.verifier})});
        const authResult=await response.json();
        if(!response.ok||!authResult.access_token)fail(401,'GitHub 授权未成功，请重新登录。');
        const userResponse=await github('https://api.github.com/user',{},authResult.access_token);
        if(!userResponse.ok)fail(401,'无法验证 GitHub 身份，请重新登录。');
        const user=await userResponse.json();
        if(String(user.id)!==env.GITHUB_OWNER_ID)fail(403,'此网站只允许站点所有者发布内容。');
        // The OAuth token is used only for identity lookup, never persisted or returned.
        const token=await signSession(env,{sub:String(user.id),login:user.login});
        return callbackHTML(env,{type:'publisher-auth',nonce,token,login:user.login});
      }catch(error){return callbackHTML(env,{type:'publisher-auth',nonce,error:error instanceof HttpError?error.message:'登录服务暂时不可用，请稍后重试。'});}
    }
    if(!path.startsWith('/api/'))fail(404,'接口不存在。');
    if(request.headers.get('origin')!==env.SITE_ORIGIN)fail(403,'请求来源不被允许。');
    if(request.method==='OPTIONS')return new Response(null,{status:204});
    const auth=request.headers.get('authorization');
    if(!auth?.startsWith('Bearer '))fail(401,'请先登录 GitHub。');
    const session=await verifySession(auth.slice(7),env,'session');
    if(session.sub!==env.GITHUB_OWNER_ID)fail(403,'此账号没有发布权限。');
    if(path==='/api/content'&&request.method==='GET')return json(await readContent());
    if(path==='/api/publish'&&request.method==='POST')return json(await publish(await requestJSON(request)));
    fail(404,'接口不存在。');
  }
  return async request => {
    let response;
    try{response=await handle(request);}catch(error){response=json({error:error instanceof HttpError?error.message:'发布服务暂时不可用，请稍后重试。'},error instanceof HttpError?error.status:502);}
    const headers=new Headers(response.headers);
    headers.set('Cache-Control','no-store');headers.set('Referrer-Policy','no-referrer');headers.set('X-Content-Type-Options','nosniff');
    if(request.headers.get('origin')===env.SITE_ORIGIN){
      headers.set('Access-Control-Allow-Origin',env.SITE_ORIGIN);headers.set('Vary','Origin');
      headers.set('Access-Control-Allow-Headers','Authorization, Content-Type');
      headers.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    }
    return new Response(response.body,{status:response.status,headers});
  };
}
