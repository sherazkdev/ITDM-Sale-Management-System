import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=path.resolve(process.argv[3] || '');
const mode=process.argv[2];
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const manifestPath=path.join(root,'SHA256-MANIFEST.json');
const excluded=new Set(['SHA256-MANIFEST.json','SHA256-MANIFEST.sha256']);
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
  const p=path.join(dir,e.name),rel=path.relative(root,p).replaceAll('\\','/');
  if(e.isSymbolicLink())throw Error('Links are not allowed in the delivery package');
  if(e.isDirectory())return walk(p);
  return excluded.has(rel)?[]:[rel];
});}
if(mode==='write'){
  const files=walk(root).sort().map(p=>({path:p,sha256:hash(path.join(root,p))}));
  const prohibited=files.filter(f=>/(^|\/)(?:\.git|\.reference|\.auth|\.env[^/]*)(\/|$)|node_modules\/@itdms\/|\.(?:dump|sqlite|db|bak|log)$/i.test(f.path));
  if(prohibited.length)throw Error('Distribution contains prohibited runtime/private files');
  fs.writeFileSync(manifestPath,JSON.stringify({algorithm:'sha256',files},null,2));
  fs.writeFileSync(path.join(root,'SHA256-MANIFEST.sha256'),hash(manifestPath)+'  SHA256-MANIFEST.json\n');
  console.log(JSON.stringify({written:files.length}));
}else if(mode==='verify'){
  const expected=fs.readFileSync(path.join(root,'SHA256-MANIFEST.sha256'),'utf8').split(' ')[0];
  if(hash(manifestPath)!==expected)throw Error('Manifest checksum mismatch');
  const {files}=JSON.parse(fs.readFileSync(manifestPath));
  for(const f of files){const p=path.resolve(root,f.path);if(!p.startsWith(root+path.sep)||hash(p)!==f.sha256)throw Error('Package integrity failure: '+f.path);}
  // Before installation, every file must be in the manifest. Never distribute an installed tree.
  const known=new Set(files.map(f=>f.path));
  if(walk(root).some(p=>!known.has(p)))throw Error('Unlisted files detected; use a clean delivery package');
  console.log(JSON.stringify({verified:files.length}));
}else throw Error('Usage: client-manifest.mjs write|verify PACKAGE_ROOT');
