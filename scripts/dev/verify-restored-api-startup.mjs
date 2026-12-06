// Starts/stops ONLY its own temporary loopback API process against the verified restored DB.
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {openSync,closeSync,readFileSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {randomBytes,createHash} from "node:crypto";
import {request} from "@playwright/test";
import pg from "pg";
import assert from "node:assert/strict";
const target="itdms_restore_full_1796494264347",folder=resolve(".reference",target);
const evidence=JSON.parse(readFileSync(resolve(folder,"evidence.json"),"utf8"));assert.equal(evidence.status,"PASS");assert.equal(evidence.target,target);
const url=new URL(process.env.DATABASE_URL??"");assert.equal(`${url.hostname}:${url.port}${url.pathname}`,"127.0.0.1:55448/itdms_e2e_utf8");url.pathname=`/${target}`;
const db=new pg.Client({connectionString:url.toString()});let child,api,log;
try{
  await db.connect();assert.equal((await db.query("SHOW data_directory")).rows[0].data_directory.replaceAll("\\","/"),evidence.sourceDirectory);
  const docs=(await db.query("SELECT stored_document_id::text AS id,sha256 FROM stored_documents ORDER BY stored_document_id")).rows;
  const listener=createServer();await new Promise((ok,fail)=>{listener.once("error",fail);listener.listen(3070,"127.0.0.1",ok);});await new Promise(ok=>listener.close(ok));
  log=openSync(resolve(folder,"api-startup.log"),"wx");
  child=spawn(process.execPath,[resolve("apps/api/dist-acceptance-5/index.js")],{cwd:resolve("."),windowsHide:true,stdio:["ignore",log,log],env:{...process.env,DATABASE_URL:url.toString(),PORT:"3070",HOST:"127.0.0.1",NODE_ENV:"production",ITDMS_STAGING_STRICT:"1",ITDMS_DISABLE_CSRF:"0",SESSION_SECRET:randomBytes(48).toString("hex"),ITDMS_SCHEDULED_JOBS:"0",STORAGE_ROOT:resolve(folder,"restored-storage"),ITDMS_ISSUANCE_TEMPLATE_PATH:"D:/ITDMS-Client-References/ITDMS_Issuance.xlsx",ITDMS_RETURN_TEMPLATE_PATH:"D:/ITDMS-Client-References/ITDMS_Return.xlsx"}});
  let ready=false;for(let i=0;i<40;i++){if(child.exitCode!==null)throw Error("Temporary API exited; inspect private startup log");try{const r=await fetch("http://127.0.0.1:3070/api/v1/health/ready");if(r.status===200){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert.ok(ready,"Temporary restored API not ready");
  api=await request.newContext({baseURL:"http://127.0.0.1:3070"});
  const login=await api.post("/api/v1/auth/login",{headers:{"x-itdms-requested-with":"itdms"},data:{username:"admin.dev",password:process.env.ITDMS_E2E_PASSWORD??"ChangeMe_DevOnly!"}});assert.equal(login.status(),200);
  for(const doc of docs){const r=await api.get(`/api/v1/documents/${doc.id}/download`);assert.equal(r.status(),200);assert.equal(createHash("sha256").update(await r.body()).digest("hex"),doc.sha256);}
  assert.equal(Number((await db.query("SELECT count(*) AS n FROM stored_documents")).rows[0].n),docs.length);
  const result={status:"PASS",target,apiPort:3070,productionValidation:true,csrfEnabled:true,attachmentsServed:docs.length,remindersDisabledForIsolatedSmoke:true,scope:"Compiled API startup/health/login/restored attachment serving under current non-admin account; not Windows service registration, reboot, TLS or packaged frontend"};
  writeFileSync(resolve(folder,"api-smoke-evidence.json"),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{
  await api?.dispose();await db.end().catch(()=>{});
  if(child&&child.exitCode===null){child.kill("SIGTERM");await new Promise(ok=>{child.once("exit",ok);setTimeout(ok,5000).unref();});}
  if(log!==undefined)closeSync(log);
}
