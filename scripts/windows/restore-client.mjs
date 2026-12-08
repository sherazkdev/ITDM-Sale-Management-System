// Operator-controlled recovery to a NEW local database and NEW storage directory only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import pg from 'pg';
const [sql,sqlHash,archive,archiveHash,database,storage]=process.argv.slice(2);
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
try {
  const url=new URL(process.env.ITDMS_RESTORE_ADMIN_URL||'');
  const role=process.env.ITDMS_RESTORE_RUNTIME_ROLE||'';
  if(!/^itdms_[a-z0-9_]{1,40}$/.test(role))throw Error('Explicit existing restricted ITDMS_RESTORE_RUNTIME_ROLE required');
  if(!['postgres:','postgresql:'].includes(url.protocol)||!['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/postgres')throw Error('Explicit local postgres maintenance URL required');
  if(!/^itdms_restore_[a-z0-9_]+$/.test(database||'')||!storage||!path.isAbsolute(storage)||fs.existsSync(storage))throw Error('NEW itdms_restore_* database and absolute NEW storage directory required');
  if(hash(sql)!==sqlHash?.toLowerCase()||hash(archive)!==archiveHash?.toLowerCase())throw Error('Backup hashes do not match');
  const list=spawnSync('tar',['-tzf',archive],{encoding:'utf8',windowsHide:true});
  const detail=spawnSync('tar',['-tvzf',archive],{encoding:'utf8',windowsHide:true});
  if(list.status||detail.status||list.stdout.split(/\r?\n/).some(p=>p.startsWith('/')||p.includes('\\')||p.includes(':')||p.split('/').includes('..'))||detail.stdout.split(/\r?\n/).some(p=>/^[lh]/.test(p)))throw Error('Unsafe or unreadable attachment archive');
  const db=new pg.Client({connectionString:url.href});await db.connect();
  try{if(!(await db.query('SELECT 1 FROM pg_roles WHERE rolname=$1 AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole',[role])).rowCount)throw Error('Restricted runtime role not found; no database created');if((await db.query('SELECT 1 FROM pg_database WHERE datname=$1',[database])).rowCount)throw Error('Restore database already exists; refusing overwrite');await db.query(`CREATE DATABASE "${database}" TEMPLATE template0 ENCODING 'UTF8'`);}finally{await db.end();}
  const result=spawnSync('psql',['-X','-v','ON_ERROR_STOP=1','--single-transaction','-f',path.resolve(sql)],{env:{...process.env,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:database},encoding:'utf8',windowsHide:true});
  if(result.status)throw Error('SQL restore failed; preserve isolated target for diagnosis');
  const restoredUrl=new URL(url);restoredUrl.pathname='/'+database;
  const grants=new pg.Client({connectionString:restoredUrl.href});await grants.connect();
  try{await grants.query(`REVOKE ALL ON DATABASE "${database}" FROM PUBLIC; GRANT CONNECT ON DATABASE "${database}" TO "${role}"; REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO "${role}"; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO "${role}"; GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO "${role}"; REVOKE ALL ON public._prisma_migrations FROM "${role}"; GRANT SELECT ON public._prisma_migrations TO "${role}"`);}finally{await grants.end();}
  fs.mkdirSync(storage);
  if(spawnSync('tar',['-xzf',archive,'-C',storage],{windowsHide:true}).status)throw Error('Attachment restore failed; preserve isolated target');
  console.log(JSON.stringify({database,storage,status:'restored; verify records and file hashes before any cutover'}));
} catch(e){console.error('Restore failed: '+(e.code||e.message));process.exitCode=1;}
