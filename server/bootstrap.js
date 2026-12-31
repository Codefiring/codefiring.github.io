// Run once as root. Never prints the generated password or puts it in process arguments.
import { openStore, setPassword } from './store.js';
import { randomBytes } from 'node:crypto';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { normalizeConversation } from './publisher.js';
process.umask(0o077);
const db=openStore(process.env.DATABASE_PATH||'/var/lib/codefiring-publisher/site.sqlite');
if(!db.prepare('SELECT 1 FROM admin').get()) {
  const password=existsSync('/root/.codefiring-admin-password') ? readFileSync('/root/.codefiring-admin-password','utf8').trim() : randomBytes(24).toString('base64url');
  if(!existsSync('/root/.codefiring-admin-password'))writeFileSync('/root/.codefiring-admin-password',password+'\n',{mode:0o600,flag:'wx'});
  await setPassword(db,'admin',password);
  console.log('Administrator initialized. Password is in the root-only credentials file.');
}
// Optional one-time migration; never overwrites conversations already in the database.
if(!db.prepare("SELECT 1 FROM metadata WHERE key='seed_imported'").get() && existsSync('/opt/codefiring-publisher/data/content.json')){
 const old=JSON.parse(readFileSync('/opt/codefiring-publisher/data/content.json','utf8'));
 db.exec('BEGIN IMMEDIATE');
 try {
  for(const value of old.conversations||[]){
   const c=normalizeConversation(value);if(db.prepare('SELECT 1 FROM conversations WHERE id=?').get(c.id))continue;
   const content=JSON.stringify(c);const version=Number(db.prepare('INSERT INTO revisions(id,content) VALUES(?,?)').run(c.id,content).lastInsertRowid);
   db.prepare('INSERT INTO conversations VALUES(?,?,?)').run(c.id,content,version);
  }db.prepare("INSERT INTO metadata VALUES('seed_imported','1')").run();db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
}
db.close();
