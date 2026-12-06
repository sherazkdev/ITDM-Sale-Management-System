import {test,before} from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import {spawnSync} from "node:child_process";
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,readdirSync,existsSync} from "node:fs";
import {resolve,join} from "node:path";
const root=resolve("."),url=new URL(process.env.DATABASE_URL??"");
assert.equal(`${url.hostname}:${url.port}${url.pathname}`,"127.0.0.1:55448/itdms_e2e_utf8");
before(async()=>{const c=new pg.Client({connectionString:url.toString()});try{await c.connect();assert.equal((await c.query("SHOW data_directory")).rows[0].data_directory.replaceAll("\\","/"),"D:/ITDM-Sale-Management-safe-integration/.reference/acceptance-20261204-pg");}finally{await c.end();}});
const fixture=()=>{const dir=mkdtempSync(join(root,".reference","backup-security-")),storage=join(dir,"storage"),backups=join(dir,"backups");mkdirSync(storage);mkdirSync(backups);writeFileSync(join(storage,"fixture.txt"),"Synthetic backup integrity fixture");return {dir,storage,backups};};
const run=(f,override={})=>spawnSync(process.execPath,["scripts/backup-itdms.mjs"],{cwd:root,env:{...process.env,DATABASE_URL:url.toString(),BACKUP_DIR:f.backups,STORAGE_ROOT:f.storage,ITDMS_BACKUP_INCLUDE_STORAGE:"1",ITDMS_BACKUP_ALLOW_PRUNE:"0",ITDMS_PG_CONTAINER:"",...override},encoding:"utf8"});
test("missing requested storage fails clearly without creating a SQL dump",()=>{
  const f=fixture(),r=run(f,{STORAGE_ROOT:join(f.dir,"absent")});assert.notEqual(r.status,0);assert.match(r.stdout,/backup_failed/);assert.doesNotMatch(r.stdout,/backup_complete/);assert.equal(readdirSync(f.backups).filter(x=>x.endsWith(".sql")).length,0);assert.ok(!existsSync(join(f.backups,".itdms-backup.lock")));
});
test("occupied backup lock is preserved and reports nonzero",()=>{
  const f=fixture(),lock=join(f.backups,".itdms-backup.lock");writeFileSync(lock,"fixture-owner");const r=run(f);assert.notEqual(r.status,0);assert.match(r.stdout,/already in progress/);assert.equal(readFileSync(lock,"utf8"),"fixture-owner");
});
test("insufficient space fails before dump and releases its own lock",()=>{
  const f=fixture(),r=run(f,{ITDMS_BACKUP_MIN_FREE_BYTES:"9007199254740991"});assert.notEqual(r.status,0);assert.match(r.stdout,/insufficient_disk_space/);assert.ok(!existsSync(join(f.backups,".itdms-backup.lock")));
});
test("database connection failure reports failure without printing the supplied password",()=>{
  const f=fixture(),password="NeverPrintThisFixturePassword123";const r=run(f,{DATABASE_URL:`postgresql://fixture:${password}@127.0.0.1:1/itdms_test`,PGCONNECT_TIMEOUT:"2"});assert.notEqual(r.status,0);assert.match(r.stdout,/backup_failed/);assert.ok(!(r.stdout+r.stderr).includes(password));
});
test("two successful backups retain prior sets by default and archive uploaded bytes",()=>{
  const f=fixture(),old=join(f.backups,"itdms-manifest-2000-fixture.json");writeFileSync(old,"preserve-me");
  for(let i=0;i<2;i++){const r=run(f);assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/backup_complete/);}
  assert.equal(readFileSync(old,"utf8"),"preserve-me");
  const manifests=readdirSync(f.backups).filter(x=>x.startsWith("itdms-manifest-")&&x!=="itdms-manifest-2000-fixture.json");assert.equal(manifests.length,2);
  for(const name of manifests){const m=JSON.parse(readFileSync(join(f.backups,name)));assert.equal(m.storageFileCount,1);const tar=spawnSync("tar",["-xOf",resolve(root,m.storageArchive),"./fixture.txt"],{encoding:"utf8"});assert.equal(tar.status,0,tar.stderr);assert.equal(tar.stdout,"Synthetic backup integrity fixture");}
});
