import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { createPublisher } from './publisher.js';
import { openStore } from './store.js';
process.umask(0o077);
const db=openStore(process.env.DATABASE_PATH||'/var/lib/codefiring-publisher/site.sqlite');
const publish=createPublisher(process.env,db);
const port=Number(process.env.PORT||8787),host=process.env.HOST||'127.0.0.1';
const server=createServer(async(incoming,outgoing)=>{
  try {
    const request=new Request(new URL(incoming.url,'http://localhost'),{method:incoming.method,headers:incoming.headers,...(['GET','HEAD'].includes(incoming.method)?{}:{body:Readable.toWeb(incoming),duplex:'half'})});
    const response=await publish(request);outgoing.writeHead(response.status,Object.fromEntries(response.headers));
    if(response.body)Readable.fromWeb(response.body).pipe(outgoing);else outgoing.end();
  }catch{outgoing.writeHead(500,{'Content-Type':'application/json'});outgoing.end('{"error":"服务暂时不可用。"}');}
});
server.headersTimeout=10000;server.requestTimeout=30000;
server.listen(port,host,()=>console.log(`Conversation service listening on ${host}:${port}`));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{db.close();process.exit(0);}));
