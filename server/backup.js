import { DatabaseSync, backup } from 'node:sqlite';
import { mkdirSync, readdirSync, unlinkSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
process.umask(0o077);
const directory=process.env.BACKUP_DIRECTORY||'/var/backups/codefiring-publisher';
mkdirSync(directory,{recursive:true,mode:0o700});
const db=new DatabaseSync(process.env.DATABASE_PATH||'/var/lib/codefiring-publisher/site.sqlite',{readOnly:true});
const filename=`site-${new Date().toISOString().replace(/[:.]/g,'-')}.sqlite`;
await backup(db,join(directory,filename));db.close();chmodSync(join(directory,filename),0o600);
// Prune only our own dated snapshots, after a successful new backup.
const snapshots=readdirSync(directory).filter(x=>/^site-\d{4}-\d\d-\d\dT[\dTZ-]+\.sqlite$/.test(x)).sort().reverse();
for(const name of snapshots.slice(30))unlinkSync(join(directory,name));
console.log('SQLite backup completed.');
