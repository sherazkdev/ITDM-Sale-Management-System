// Read-only snapshot + authorized attachment downloads, restoring ONLY to a new target.
import pg from "pg";
import {request} from "@playwright/test";
import {createHash} from "node:crypto";
import {mkdirSync,writeFileSync,readFileSync,existsSync} from "node:fs";
import {resolve,dirname,sep} from "node:path";
import {spawnSync} from "node:child_process";
import assert from "node:assert/strict";
const url=new URL(process.env.DATABASE_URL??"");
assert.equal(`${url.hostname}:${url.port}${url.pathname}`,"127.0.0.1:55448/itdms_e2e_utf8");
const expected="D:/ITDM-Sale-Management-safe-integration/.reference/acceptance-20261204-pg";
const target=`itdms_restore_full_${Date.now()}`,output=resolve(".reference",target);
const source=new pg.Client({connectionString:url.toString()});
const adminUrl=new URL(url);adminUrl.pathname="/postgres";
const admin=new pg.Client({connectionString:adminUrl.toString()});
const childEnv={...process.env,PGHOST:url.hostname,PGPORT:url.port,PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password)};
const ident=x=>'"'+x.replaceAll('"','""')+'"';
const digest=b=>createHash("sha256").update(b).digest("hex");
const run=(tool,args)=>{const r=spawnSync(tool,args,{env:childEnv,encoding:"utf8",maxBuffer:4*1024*1024});if(r.status!==0)throw Error(`${tool} failed: ${r.error?.message??r.stderr}`);};
const safeFile=(root,key)=>{const p=resolve(root,key);if(!p.startsWith(root+sep))throw Error("Unsafe storage key");return p;};
async function fingerprint(client,tables){const data={};for(const table of tables){const rows=(await client.query(`SELECT to_jsonb(t)::text AS row FROM public.${ident(table)} t ORDER BY to_jsonb(t)::text`)).rows.map(r=>r.row);data[table]={count:rows.length,sha256:digest(rows.join("\n"))};}return data;}
let api,restored;
try{
  await source.connect();await admin.connect();
  for(const client of [source,admin])assert.equal((await client.query("SHOW data_directory")).rows[0].data_directory.replaceAll("\\","/"),expected);
  assert.equal((await admin.query("SELECT 1 FROM pg_database WHERE datname=$1",[target])).rowCount,0);
  mkdirSync(output);const staged=resolve(output,"backup-storage"),restoredStorage=resolve(output,"restored-storage");mkdirSync(staged);mkdirSync(restoredStorage);
  api=await request.newContext({baseURL:"http://127.0.0.1:3041"});
  const login=await api.post("/api/v1/auth/login",{headers:{"x-itdms-requested-with":"itdms"},data:{username:process.env.ITDMS_E2E_USER??"admin.dev",password:process.env.ITDMS_E2E_PASSWORD??"ChangeMe_DevOnly!"}});
  assert.equal(login.status(),200,"Acceptance fixture login failed");
  await source.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const snapshot=(await source.query("SELECT pg_export_snapshot() AS id")).rows[0].id;
  const tables=(await source.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(r=>r.tablename);
  const before=await fingerprint(source,tables);
  const documents=(await source.query("SELECT stored_document_id::text AS id,storage_key,sha256,size_bytes::text FROM stored_documents ORDER BY stored_document_id")).rows;
  assert.ok(documents.length>0,"Attachment recovery requires actual persisted documents");
  for(const doc of documents){
    const response=await api.get(`/api/v1/documents/${doc.id}/download`);assert.equal(response.status(),200,`Download failed for fixture document ${doc.id}`);
    const bytes=await response.body();assert.equal(digest(bytes),doc.sha256);assert.equal(String(bytes.length),doc.size_bytes);
    const file=safeFile(staged,doc.storage_key);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,bytes,{flag:"wx"});
  }
  const archive=resolve(output,"attachments.tar.gz"),dump=resolve(output,"database.dump");
  run("tar",["-czf",archive,"-C",staged,"."]);
  run("pg_dump",["--format=custom","--no-owner","--no-acl","--snapshot",snapshot,"--file",dump,"--dbname","itdms_e2e_utf8"]);
  await source.query("COMMIT");
  await admin.query(`CREATE DATABASE ${ident(target)} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`);
  run("pg_restore",["--exit-on-error","--no-owner","--no-acl","--dbname",target,dump]);
  run("tar",["-xzf",archive,"-C",restoredStorage]);
  const restoredUrl=new URL(url);restoredUrl.pathname=`/${target}`;restored=new pg.Client({connectionString:restoredUrl.toString()});await restored.connect();
  const after=await fingerprint(restored,tables);assert.deepEqual(after,before,"Restored table contents differ from snapshot");
  const recovered=(await restored.query("SELECT stored_document_id::text AS id,storage_key,sha256,size_bytes::text FROM stored_documents ORDER BY stored_document_id")).rows;
  assert.deepEqual(recovered,documents);
  for(const doc of recovered){const bytes=readFileSync(safeFile(restoredStorage,doc.storage_key));assert.equal(digest(bytes),doc.sha256);assert.equal(String(bytes.length),doc.size_bytes);}
  const orphanLinks=Number((await restored.query("SELECT count(*) AS n FROM document_links l LEFT JOIN stored_documents d USING(stored_document_id) WHERE d.stored_document_id IS NULL")).rows[0].n);
  const unvalidated=Number((await restored.query("SELECT count(*) AS n FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace AND NOT convalidated")).rows[0].n);
  assert.equal(orphanLinks,0);assert.equal(unvalidated,0);
  const evidence={status:"PASS",target,tableCount:tables.length,allTableContentsMatch:true,attachmentsRestored:documents.length,allAttachmentHashesMatch:true,orphanLinks,unvalidatedForeignKeys:unvalidated,databaseArchiveSha256:digest(readFileSync(dump)),storageArchiveSha256:digest(readFileSync(archive)),sourceDirectory:expected,sourceChanges:"Only normal login/download audit/session entries via authorized API; business rows unchanged. Dump uses pre-download snapshot.",method:"Uploaded bytes collected by authorized API because storage root not visible in agent filesystem; does not verify scheduler filesystem capture.",before,after};
  writeFileSync(resolve(output,"evidence.json"),JSON.stringify(evidence,null,2));console.log(JSON.stringify({status:"PASS",target,tableCount:tables.length,attachmentsRestored:documents.length,evidence:resolve(output,"evidence.json")}));
}catch(error){if(existsSync(output))writeFileSync(resolve(output,"failure.json"),JSON.stringify({status:"FAIL",message:String(error)},null,2));throw error;}
finally{await source.end().catch(()=>{});await admin.end().catch(()=>{});await restored?.end().catch(()=>{});await api?.dispose();}
