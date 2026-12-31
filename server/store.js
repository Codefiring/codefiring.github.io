import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const derive = promisify(scrypt);
export const tokenHash = value => createHash('sha256').update(value).digest('hex');
export async function passwordHash(password, salt) {
  return (await derive(password, salt, 64, {N:32768,r:8,p:1,maxmem:64*1024*1024})).toString('hex');
}
export function openStore(path) {
  if(path !== ':memory:') mkdirSync(dirname(path), {recursive:true,mode:0o700});
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS admin (id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, content TEXT NOT NULL, version INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS revisions (version INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, content TEXT, deleted INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);`);
  return db;
}
export async function setPassword(db, username, password) {
  if(typeof password!=='string'||password.length<12||password.length>256)throw new Error('密码需要 12–256 个字符。');
  const salt=randomBytes(24).toString('hex');const hash=await passwordHash(password,salt);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO admin VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET username=excluded.username,salt=excluded.salt,hash=excluded.hash').run(username,salt,hash);
    db.prepare('DELETE FROM sessions').run();db.exec('COMMIT');
  } catch(error){db.exec('ROLLBACK');throw error;}
}
export async function verifyPassword(db, username, password) {
  const admin=db.prepare('SELECT * FROM admin WHERE id=1').get();
  const expected=admin?.hash||'0'.repeat(128);
  const actual=await passwordHash(password,admin?.salt||'0'.repeat(48));
  return timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(actual,'hex'))&&admin?.username===username&&db.prepare('SELECT hash FROM admin WHERE id=1').get()?.hash===expected;
}
export function createSession(db) {
  const token=randomBytes(32).toString('base64url');const expires=Date.now()+8*60*60*1000;
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES(?,?)').run(tokenHash(token),expires);
  return {token,expires};
}
export function listConversations(db) {
  return db.prepare('SELECT content,version FROM conversations ORDER BY json_extract(content,\'$.date\') DESC, version DESC').all().map(row=>({...JSON.parse(row.content),version:row.version}));
}
