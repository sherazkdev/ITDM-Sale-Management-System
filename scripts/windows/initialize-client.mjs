// Fresh standalone databases only. No demo seed, reset, existing-user update or cloud target.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

export function validateSetup(env) {
  const admin = new URL(env.ITDMS_SETUP_ADMIN_URL || '');
  if (!['postgres:', 'postgresql:'].includes(admin.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(admin.hostname) || admin.pathname !== '/postgres') throw Error('Setup requires a loopback PostgreSQL maintenance database named postgres');
  const database = env.ITDMS_SETUP_DATABASE || '';
  const role = env.ITDMS_SETUP_ROLE || '';
  if (!/^itdms_[a-z0-9_]{1,40}$/.test(database) || !/^itdms_[a-z0-9_]{1,40}$/.test(role)) throw Error('Explicit itdms_ database and runtime role names are required');
  if (!/^[A-Za-z0-9_.-]{3,64}$/.test(env.ITDMS_SETUP_USERNAME || '') || (env.ITDMS_SETUP_PASSWORD || '').length < 16) throw Error('Explicit admin username and unique password of at least 16 characters required');
  const apiPort = Number(env.ITDMS_SETUP_API_PORT || 3000), webPort = Number(env.ITDMS_SETUP_WEB_PORT || 3011);
  if (![apiPort, webPort].every(n => Number.isInteger(n) && n > 1024 && n <= 65535) || apiPort === webPort) throw Error('Distinct unprivileged API/web ports required');
  return { admin, database, role, apiPort, webPort };
}
export async function initialize(root, env = process.env) {
  const {admin, database, role, apiPort, webPort} = validateSetup(env);
  root = path.resolve(root);
  const config = path.join(root, 'config');
  if (['api.env','web.env.local','installation.json'].some(n => fs.existsSync(path.join(config,n)))) throw Error('Existing installation/configuration detected; refusing to overwrite');
  const app = path.join(root, 'app');
  const templates = { 'Issuance.xlsx':'ffc26c2f62b6fb8539f86b16517ea33bab458e9c9d73bd7b0ed894da19caeda4', 'Return.xlsx':'d1dc5237d54fbd070d4073c340090849069dba6f3c54fe8942d9552093f7750d' };
  for (const [name, expected] of Object.entries(templates)) {
    if (crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'data/client-templates',name))).digest('hex') !== expected) throw Error('Official template hash mismatch');
  }
  const { PermissionKeys } = await import(pathToFileURL(path.join(app,'apps/api/dist/shared/auth/permissions.js')));
  const db = new pg.Client({connectionString:admin.href});
  const quote = s => '"' + s.replaceAll('"','""') + '"';
  const password = crypto.randomBytes(36).toString('hex');
  const target = new URL(admin); target.pathname = '/' + database;
  let prisma;
  await db.connect();
  try {
    if ((await db.query('SELECT 1 FROM pg_database WHERE datname=$1',[database])).rowCount || (await db.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role])).rowCount) throw Error('Database or runtime role already exists; no changes made');
    await db.query(`CREATE ROLE ${quote(role)} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${password}'`);
    await db.query(`CREATE DATABASE ${quote(database)} TEMPLATE template0 ENCODING 'UTF8'`);
    const result = spawnSync(process.execPath, [path.join(app,'node_modules/prisma/build/index.js'),'migrate','deploy','--schema',path.join(app,'apps/api/prisma/schema.prisma')], {cwd:app, env:{...env,DATABASE_URL:target.href}, encoding:'utf8', windowsHide:true});
    if (result.status !== 0) throw Error('Fresh migration failed; preserve the new database for diagnosis. No existing database was altered');
    prisma = new PrismaClient({datasources:{db:{url:target.href}}});
    await prisma.$transaction(async tx => {
      if (await tx.user.count()) throw Error('Database is not empty; refusing admin bootstrap');
      const r = await tx.role.upsert({where:{roleKey:'admin'},create:{roleKey:'admin',displayName:'Administrator',isSystem:true,isActive:true},update:{}});
      for (const permissionKey of Object.values(PermissionKeys)) {
        const p = await tx.permission.upsert({where:{permissionKey},create:{permissionKey},update:{}});
        await tx.rolePermission.upsert({where:{roleId_permissionId:{roleId:r.roleId,permissionId:p.permissionId}},create:{roleId:r.roleId,permissionId:p.permissionId},update:{}});
      }
      const user = await tx.user.create({data:{username:env.ITDMS_SETUP_USERNAME,displayName:'Administrator',passwordHash:await bcrypt.hash(env.ITDMS_SETUP_PASSWORD,12),passwordChangedAt:new Date()}});
      await tx.userRole.create({data:{userId:user.userId,roleId:r.roleId}});
    }, {timeout:60000});
    const grants = new pg.Client({connectionString:target.href}); await grants.connect();
    try {
      await grants.query(`REVOKE ALL ON DATABASE ${quote(database)} FROM PUBLIC; GRANT CONNECT ON DATABASE ${quote(database)} TO ${quote(role)}; REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO ${quote(role)}; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ${quote(role)}; GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO ${quote(role)}; REVOKE ALL ON TABLE public._prisma_migrations FROM ${quote(role)}; GRANT SELECT ON TABLE public._prisma_migrations TO ${quote(role)}`);
    } finally {await grants.end();}
    const runtime = new URL(target); runtime.username=role; runtime.password=password;
    const normalized = root.replaceAll('\\','/');
    const values = {NODE_ENV:'production',HOST:'127.0.0.1',PORT:apiPort,DATABASE_URL:runtime.href,SESSION_SECRET:crypto.randomBytes(48).toString('hex'),STORAGE_ROOT:normalized+'/data/storage/private',BACKUP_DIR:normalized+'/data/backups',ITDMS_BACKUP_INCLUDE_STORAGE:'1',ITDMS_BACKUP_ALLOW_PRUNE:'0',ITDMS_ISSUANCE_TEMPLATE_PATH:normalized+'/data/client-templates/Issuance.xlsx',ITDMS_RETURN_TEMPLATE_PATH:normalized+'/data/client-templates/Return.xlsx'};
    fs.writeFileSync(path.join(config,'api.env'),Object.entries(values).map(([k,v])=>k+'='+JSON.stringify(String(v))).join('\n')+'\n',{flag:'wx'});
    fs.writeFileSync(path.join(config,'web.env.local'),`ITDMS_API_URL=http://127.0.0.1:${apiPort}\nNEXT_TELEMETRY_DISABLED=1\n`,{flag:'wx'});
    fs.writeFileSync(path.join(app,'client-ports.json'),JSON.stringify({apiPort,webPort}),{flag:'wx'});
    fs.writeFileSync(path.join(config,'installation.json'),JSON.stringify({database,role,apiPort,webPort,installedAt:new Date().toISOString()},null,2),{flag:'wx'});
    return {database,role,apiPort,webPort,status:'initialized'};
  } finally {await prisma?.$disconnect(); await db.end();}
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(await initialize(process.argv[2]))); }
  catch(error) { console.error('Client initialization failed: ' + (error.code || (error.message.startsWith('Invalid URL')?'Missing setup parameters':error.message))); process.exitCode=1; }
}
