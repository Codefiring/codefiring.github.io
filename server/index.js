import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { createPublisher } from './publisher.js';

let publish;
try { publish = createPublisher(process.env); }
catch (error) {
  console.error(`Publisher not configured: ${error.message}`);
  publish = async request => new Response(JSON.stringify({error:'发布服务尚未完成 GitHub 配置，请联系站点管理员。',ready:false}), {status:503,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...(request.headers.get('origin')===process.env.SITE_ORIGIN?{'Access-Control-Allow-Origin':process.env.SITE_ORIGIN,'Vary':'Origin'}:{})}});
}
const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '127.0.0.1';
const server = createServer(async (incoming, outgoing) => {
  try {
    const request = new Request(new URL(incoming.url, process.env.PUBLIC_URL || 'http://127.0.0.1'), {
      method:incoming.method, headers:incoming.headers,
      ...(['GET','HEAD'].includes(incoming.method) ? {} : {body:Readable.toWeb(incoming),duplex:'half'})
    });
    const response=await publish(request);
    outgoing.writeHead(response.status,Object.fromEntries(response.headers));
    if(response.body)Readable.fromWeb(response.body).pipe(outgoing);else outgoing.end();
  }catch{outgoing.writeHead(500,{'Content-Type':'application/json'});outgoing.end('{"error":"服务暂时不可用。"}');}
});
server.headersTimeout=10000;server.requestTimeout=30000;
server.listen(port,host,()=>console.log(`Publisher listening on ${host}:${port}`));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
