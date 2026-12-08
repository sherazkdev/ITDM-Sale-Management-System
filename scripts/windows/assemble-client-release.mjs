// Runtime allowlist. Never copy developer workspaces, fixture databases, auth state or env files.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import crypto from 'node:crypto';
const source=process.cwd(),dest=path.resolve(process.argv[2]||'');
if(!process.argv[2]||fs.existsSync(dest)||dest.startsWith(source+path.sep))throw Error('Specify a NEW package directory outside the source tree');
const license=process.env.ITDMS_NODE_LICENSE_PATH || path.join(path.dirname(process.execPath),'LICENSE');
if(!fs.existsSync(license)||!fs.readFileSync(license,'utf8').startsWith('Node.js is licensed for use as follows:'))throw Error('Provide the reviewed official license matching the bundled Node version through ITDMS_NODE_LICENSE_PATH');
for(const required of ['apps/api/dist/index.js','apps/web/.next/BUILD_ID','node_modules/.prisma/client/index.js'])if(!fs.existsSync(path.join(source,required)))throw Error('Required fresh build missing: '+required);
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const sourceChanges=execFileSync('git',['diff','HEAD','--name-only'],{encoding:'utf8'}).trim().split('\n').filter(p=>p && p!=='apps/web/next-env.d.ts');
if(sourceChanges.length && process.env.ITDMS_REHEARSAL_UNCOMMITTED!=='1')throw Error('Commit reviewed release source before final packaging');
const windowsAllow=['initialize-client.mjs','client-manifest.mjs','install-client.ps1','launch-client.ps1','create-desktop-shortcut.ps1','register-client-services.ps1','start-itdms-production.ps1','stop-itdms-production.ps1','wait-postgres.ps1','preflight-check.ps1','production-smoke.ps1','run-scheduled-backup.ps1','register-weekly-backup.example.ps1','restore-client.mjs'];
const copy=(rel,target=rel)=>{fs.cpSync(path.join(source,rel),path.join(dest,'app',target),{recursive:true,filter:p=>{
  const r=path.relative(source,p).replaceAll('\\','/');
  if(r.startsWith('deploy/windows/') && !['env.api.production.example','env.web.production.example','nssm-services.example.ps1'].includes(path.basename(p)))return false;
  if(r.startsWith('scripts/windows/') && !windowsAllow.includes(path.basename(p)))return false;
  return !/(^|\/)(?:\.cache|\.auth|\.reference|\.git|\.env[^/]*)(\/|$)|node_modules\/@itdms(\/|$)|apps\/web\/\.next\/cache(\/|$)/.test(r) && !fs.lstatSync(p).isSymbolicLink();
}});};
for(const rel of ['apps/api/dist','apps/api/prisma/schema.prisma','apps/api/prisma/migrations','apps/api/package.json','apps/api/node_modules','apps/web/.next','apps/web/public','apps/web/package.json','apps/web/next.config.ts','apps/web/node_modules','node_modules','package.json','package-lock.json','deploy/windows','scripts/windows','scripts/backup-itdms.mjs']){
  if(fs.existsSync(path.join(source,rel)))copy(rel);
  else if(!['apps/web/public','apps/api/node_modules','apps/web/node_modules'].includes(rel))throw Error('Required build asset missing: '+rel);
}
// Only reviewed installation/runtime helpers belong in the Windows distribution.

for(const rel of ['config','logs','data/storage/private','data/backups','data/client-templates','runtime','install/scripts'])fs.mkdirSync(path.join(dest,rel),{recursive:true});
for(const name of ['Issuance.xlsx','Return.xlsx']){
  const input=process.env['ITDMS_'+name.split('.')[0].toUpperCase()+'_TEMPLATE_PATH'];if(!input)throw Error('Explicit official template paths required');
  fs.copyFileSync(input,path.join(dest,'data/client-templates',name));
}
fs.copyFileSync(process.execPath,path.join(dest,'runtime/node.exe'));
if(process.env.ITDMS_NSSM_EXE)fs.copyFileSync(process.env.ITDMS_NSSM_EXE,path.join(dest,'runtime/nssm.exe'));
fs.copyFileSync(license,path.join(dest,'runtime/NODE-LICENSE.txt'));
for(const name of ['env.api.production.example','env.web.production.example'])fs.copyFileSync(path.join(source,'deploy/windows',name),path.join(dest,'config',name));
for(const name of windowsAllow)if(fs.existsSync(path.join(source,'scripts/windows',name)))fs.copyFileSync(path.join(source,'scripts/windows',name),path.join(dest,'install/scripts',name));
for(const name of ['INSTALL_CLIENT_WINDOWS.md','START_STOP_TROUBLESHOOTING.md','BACKUP_RESTORE_CLIENT.md','CLIENT_UAT_CHECKLIST.md','FINAL_DELIVERY_REPORT.md'])if(fs.existsSync(path.join(source,'docs/deployment',name)))fs.copyFileSync(path.join(source,'docs/deployment',name),path.join(dest,name));
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
fs.writeFileSync(path.join(dest,'RELEASE.json'),JSON.stringify({commit:sha,uncommittedRehearsal:sourceChanges.length>0,node:process.version,lts:process.release.lts,webBuildId:fs.readFileSync(path.join(source,'apps/web/.next/BUILD_ID'),'utf8').trim(),nodeSha256:hash(process.execPath),prerequisites:['Native PostgreSQL 18 x64 with pg_trgm and matching pg_dump/pg_restore/psql',process.env.ITDMS_NSSM_EXE?'Bundled NSSM x64; client IT must approve service identities':'Client-approved NSSM x64 for automatic Windows services'],clientPcVerified:false},null,2));
execFileSync(process.execPath,[path.join(source,'scripts/windows/client-manifest.mjs'),'write',dest],{stdio:'inherit'});
console.log(JSON.stringify({package:dest,commit:sha}));
