import { tokenHash, verifyPassword, setPassword, createSession, listConversations } from './store.js';
class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new HttpError(status,message);};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8'}});
export function normalizeConversation(value) {
  if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'对话格式不正确。');
  const result={};
  for(const [field,limit] of Object.entries({id:160,title:160,summary:300,date:10,markdown:250000})) {
    if(typeof value[field]!=='string'||value[field].length>limit)fail(400,`对话字段 ${field} 缺失或过长。`);
    result[field]=value[field];
  }
  if(!result.id.trim()||!result.title.trim()||!result.markdown.trim())fail(400,'请填写标题和正文。');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(result.date)||Number.isNaN(Date.parse(result.date))||new Date(result.date).toISOString().slice(0,10)!==result.date)fail(400,'日期不正确。');
  if(!Array.isArray(value.tags)||value.tags.length>20||value.tags.some(t=>typeof t!=='string'||t.length>60))fail(400,'标签最多 20 个，每个不超过 60 个字符。');
  result.tags=[...value.tags];return result;
}
async function readJSON(request,limit=1_000_000) {
  if(!request.headers.get('content-type')?.startsWith('application/json'))fail(415,'需要 JSON 格式。');
  if(Number(request.headers.get('content-length'))>limit)fail(413,'请求内容过大。');
  const reader=request.body?.getReader();if(!reader)fail(400,'请求内容为空。');
  let size=0;const chunks=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();fail(413,'请求内容过大。');}chunks.push(value);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail(400,'JSON 格式错误。');}
}
function checkVersion(value) {
  if(value!==null&&(!Number.isSafeInteger(value)||value<1))fail(400,'缺少有效的原始版本，请重新载入对话。');
}
export function createPublisher(env,db) {
  if(!env.SITE_ORIGIN||new URL(env.SITE_ORIGIN).protocol!=='https:'||new URL(env.SITE_ORIGIN).origin!==env.SITE_ORIGIN)throw new Error('SITE_ORIGIN must be an HTTPS origin.');
  let activeChecks=0;
  function limitLogin(request) {
    const now=Date.now();db.prepare('DELETE FROM attempts WHERE until < ?').run(now);
    const ip=request.headers.get('x-real-ip')||'local';
    for(const [key,limit] of [[`ip:${ip}`,10],['global',100]]) {
      const entry=db.prepare('SELECT count FROM attempts WHERE key=?').get(key);
      if(entry?.count>=limit)fail(429,'尝试次数过多，请 15 分钟后再试。');
    }
    for(const key of [`ip:${ip}`,'global'])db.prepare('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1').run(key,now+15*60*1000);
    if(activeChecks>=2)fail(429,'登录服务繁忙，请稍后重试。');
  }
  async function checkPassword(request,username,password) {
    if(typeof username!=='string'||username.length>80||typeof password!=='string'||password.length>256)fail(400,'用户名或密码格式不正确。');
    limitLogin(request);activeChecks++;
    try {if(!await verifyPassword(db,username,password))fail(401,'用户名或密码不正确。');}
    finally{activeChecks--;}
  }
  function authorize(request) {
    const auth=request.headers.get('authorization');
    if(!auth?.startsWith('Bearer ')||auth.length>200)fail(401,'请先登录管理员账号。');
    const hash=tokenHash(auth.slice(7));const row=db.prepare('SELECT expires FROM sessions WHERE hash=?').get(hash);
    if(!row||row.expires<Date.now()){db.prepare('DELETE FROM sessions WHERE hash=?').run(hash);fail(401,'登录已失效，请重新登录。');}
    return hash;
  }
  function save(body) {
    const conversation=normalizeConversation(body.conversation);checkVersion(body.baseVersion);
    const content=JSON.stringify(conversation);
    db.exec('BEGIN IMMEDIATE');
    try {
      const current=db.prepare('SELECT content,version FROM conversations WHERE id=?').get(conversation.id);
      if(current?.content===content){db.exec('COMMIT');return {...conversation,version:current.version};}
      if((current?.version??null)!==body.baseVersion)fail(409,'对话已被修改，草稿已保留。请备份草稿后重新载入最新版本。');
      const size=db.prepare('SELECT COALESCE(SUM(length(CAST(content AS BLOB))),0) AS size FROM conversations WHERE id<>?').get(conversation.id).size;
      if(size+Buffer.byteLength(content)>50*1024*1024)fail(413,'公开对话内容超过 50 MB，请先归档。');
      const version=Number(db.prepare('INSERT INTO revisions(id,content) VALUES(?,?)').run(conversation.id,content).lastInsertRowid);
      db.prepare('INSERT INTO conversations VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content,version=excluded.version').run(conversation.id,content,version);
      db.exec('COMMIT');return {...conversation,version};
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  function remove(body) {
    if(typeof body.id!=='string'||!Number.isSafeInteger(body.baseVersion))fail(400,'删除请求格式不正确。');
    db.exec('BEGIN IMMEDIATE');
    try {
      const current=db.prepare('SELECT content,version FROM conversations WHERE id=?').get(body.id);
      if(!current)fail(404,'对话不存在。');
      if(current.version!==body.baseVersion)fail(409,'对话已被修改，请重新载入后再删除。');
      db.prepare('INSERT INTO revisions(id,content,deleted) VALUES(?,?,1)').run(body.id,current.content);
      db.prepare('DELETE FROM conversations WHERE id=?').run(body.id);
      db.exec('COMMIT');return {deleted:body.id};
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  async function handle(request) {
    let path=new URL(request.url).pathname;
    if(path.startsWith('/publisher/'))path=path.slice('/publisher'.length);
    if(path==='/health'&&request.method==='GET')return json({ok:true,storage:'sqlite',adminConfigured:!!db.prepare('SELECT 1 FROM admin').get()});
    if(request.method==='OPTIONS')return new Response(null,{status:204});
    // Public content may be read without an account; write routes require exact Origin and a session.
    if(path==='/api/conversations'&&request.method==='GET')return json({conversations:listConversations(db)});
    if(path.startsWith('/api/conversations/')&&request.method==='GET'){
      let id;try{id=decodeURIComponent(path.slice('/api/conversations/'.length));}catch{fail(400,'无效链接。');}
      const row=db.prepare('SELECT content,version FROM conversations WHERE id=?').get(id);
      if(!row)fail(404,'对话不存在。');return json({conversation:{...JSON.parse(row.content),version:row.version}});
    }
    if(request.headers.get('origin')!==env.SITE_ORIGIN)fail(403,'请求来源不被允许。');
    if(path==='/api/login'&&request.method==='POST'){
      const body=await readJSON(request,4096);await checkPassword(request,body.username,body.password);
      return json({...createSession(db),login:body.username});
    }
    const session=authorize(request);
    if(path==='/api/logout'&&request.method==='POST'){db.prepare('DELETE FROM sessions WHERE hash=?').run(session);return json({ok:true});}
    if(path==='/api/password'&&request.method==='POST'){
      const body=await readJSON(request,4096);const admin=db.prepare('SELECT username FROM admin WHERE id=1').get();
      await checkPassword(request,admin.username,body.currentPassword);
      if(typeof body.newPassword!=='string'||body.newPassword.length<12||body.newPassword.length>256)fail(400,'新密码需要 12–256 个字符。');
      await setPassword(db,admin.username,body.newPassword);return json({ok:true});
    }
    if(path==='/api/conversations'&&request.method==='POST')return json({conversation:save(await readJSON(request))});
    if(path==='/api/conversations/delete'&&request.method==='POST')return json(remove(await readJSON(request,4096)));
    if(path==='/api/export'&&request.method==='GET')return json({format:'codefiring-conversations-v1',exportedAt:new Date().toISOString(),conversations:listConversations(db)});
    fail(404,'接口不存在。');
  }
  return async request=>{
    let response;try{response=await handle(request);}catch(error){response=json({error:error instanceof HttpError?error.message:'服务暂时不可用，草稿已保留。'},error instanceof HttpError?error.status:500);}
    const headers=new Headers(response.headers);headers.set('Cache-Control','no-store');headers.set('X-Content-Type-Options','nosniff');headers.set('Referrer-Policy','no-referrer');
    if(request.headers.get('origin')===env.SITE_ORIGIN){headers.set('Access-Control-Allow-Origin',env.SITE_ORIGIN);headers.set('Vary','Origin');headers.set('Access-Control-Allow-Headers','Authorization, Content-Type');headers.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');}
    return new Response(response.body,{status:response.status,headers});
  };
}
