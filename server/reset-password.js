import {openStore,setPassword} from './store.js';
const chunks=[];for await(const chunk of process.stdin)chunks.push(chunk);
const password=Buffer.concat(chunks).toString('utf8').trim();
const db=openStore(process.env.DATABASE_PATH||'/var/lib/codefiring-publisher/site.sqlite');
await setPassword(db,'admin',password);db.close();console.log('Administrator password updated; existing sessions revoked.');
