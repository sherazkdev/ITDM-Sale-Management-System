import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync} from "node:fs";
import {resolve,join,dirname} from "node:path";
const root=resolve(".");
const invoke=(script,args=[],env={})=>spawnSync(process.execPath,[resolve(script),...args],{cwd:root,env:{...process.env,...env},encoding:"utf8"});
test("rehearsal refuses missing explicit configuration before connecting",()=>{
  const r=invoke("scripts/windows/ensure-rehearsal-database.mjs",[],{ADMIN_DATABASE_URL:"",REHEARSAL_DB_NAME:""});
  assert.notEqual(r.status,0);assert.match(r.stderr,/Explicit admin URL/);
});
test("rehearsal refuses personal5433 before connecting",()=>{
  const r=invoke("scripts/windows/ensure-rehearsal-database.mjs",[],{ADMIN_DATABASE_URL:"postgresql://fixture:unused@127.0.0.1:5433/postgres",REHEARSAL_DB_NAME:"itdms_deploy_rehearsal_guard"});
  assert.notEqual(r.status,0);assert.match(r.stderr,/personal port5433 forbidden/);
});
test("package manifest refuses incomplete build",()=>{
  const dir=mkdtempSync(join(root,".reference","package-incomplete-"));
  const r=invoke("scripts/windows/write-package-manifest.mjs",[dir]);
  assert.notEqual(r.status,0);assert.match(r.stderr,/Package incomplete/);
});
test("manifest includes template hashes and excludes itself on repeated generation",()=>{
  const dir=mkdtempSync(join(root,".reference","package-manifest-fixture-")),app=join(dir,"app");
  for(const name of ["apps/api/dist/index.js","apps/web/.next/BUILD_ID","apps/api/prisma/schema.prisma","package-lock.json","node_modules/next/dist/bin/next","deploy/windows/fixture.example","../data/client-templates/Issuance.xlsx","../data/client-templates/Return.xlsx"]){const file=join(app,name);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,"synthetic manifest fixture");}
  const r=invoke("scripts/windows/write-package-manifest.mjs",[app]);assert.equal(r.status,0,r.stderr);
  const path=join(app,"deploy/windows/PACKAGE-MANIFEST.json"),first=JSON.parse(readFileSync(path));
  assert.equal(first.officialTemplates.length,2);
  const again=invoke("scripts/windows/write-package-manifest.mjs",[app]);assert.equal(again.status,0,again.stderr);
  const second=JSON.parse(readFileSync(path));assert.deepEqual(first.files,second.files);
  assert.ok(!second.files.some(f=>f.path.endsWith("PACKAGE-MANIFEST.json")));
});
