# ITDMS standalone Windows installation

Use the reviewed Windows release branch, not main. Main has a hosted auto-deployment integration. This is a local browser application, not Electron; Docker and cloud credentials are unnecessary.

1. Client IT approves Windows x64, native PostgreSQL 18 (including pg_trgm, psql, pg_dump, pg_restore), and NSSM x64. The package includes Node 26.13.1 LTS (Lithium); confirm organization support and verify its signature/hash. The native PostgreSQL installer is NOT bundled: obtain the approved installer before going offline. The final package includes the existing reviewed NSSM 2.24-101 x64 binary; verify its manifest hash and client IT approval before registration. Keep application/runtime directories administrator-writable and ordinary users read/execute only.
2. Extract the delivery archive into a NEW C:\ITDMS directory. Never extract over an existing installation. Compare archive SHA-256 and SHA256-MANIFEST.sha256 against the separately supplied checksum. Review script provenance/signatures and individual Zone.Identifier markers. Use organization-approved signing or individually reviewed trust handling; no ExecutionPolicy Bypass, directory unblock or system policy change.
3. Install PostgreSQL as an automatic native Windows service with a dedicated approved identity and loopback-only listener. Record its actual service name. The initial database owner credentials remain with client IT. Confirm pg_dump --version matches the server major version and put approved tools on the operator/backup task PATH.
4. In an approved PowerShell session, run:

```powershell
C:\ITDMS\runtime\node.exe C:\ITDMS\app\scripts\windows\client-manifest.mjs verify C:\ITDMS
& C:\ITDMS\app\scripts\windows\install-client.ps1 -PackageRoot C:\ITDMS -Initialize
```

The installer prompts privately for PostgreSQL owner credentials and a NEW ITDMS admin username/password (minimum 16 characters). It refuses existing database/role/configuration, applies 21 reviewed migrations to its NEW database only, creates an admin without demo records, generates a unique restricted runtime database account/session secret, and writes protected config. No developer seed is run. Defaults: database itdms_client, role itdms_runtime, PostgreSQL 5432, API 3000, web 3011. Explicit parameters support different agreed ports. On failure preserve the new target/logs for diagnosis; do not reset or rerun over it.

5. Protect config/api.env and config/web.env.local. Runtime credentials must never appear in Git, support screenshots or email. The application account has DML/sequence access but no schema ownership, superuser, database creation or role administration. Future migrations require the separate owner account and a verified backup. Original workbook paths and persistent storage/backups are derived from PackageRoot.
6. With explicit client IT approval, elevated service registration:

```powershell
& C:\ITDMS\app\scripts\windows\register-client-services.ps1 -PackageRoot C:\ITDMS -NssmExe C:\ITDMS\runtime\nssm.exe -PostgresService postgresql-x64-18
# Review the preview; substitute actual approved service/binary paths.
# Repeat with -Register only when authorized.
```

The registration script refuses existing ITDMS services. It configures separate NT SERVICE\ITDMS-API and NT SERVICE\ITDMS-Web virtual identities, automatic start, dependencies, crash restart and rotating logs. It does not start services. Verify ACLs and identities before Start-Service ITDMS-API, then Start-Service ITDMS-Web. Never leave services running as LocalSystem. Virtual identities require client IT approval; if policy disallows them, do not register until an approved alternative is reviewed.
7. Check http://127.0.0.1:3000/api/v1/health/ready and http://127.0.0.1:3011/login. API/Web dependencies are not proof of readiness. Use the new admin to verify login and official exports. No inbound firewall rule is required.
8. As the normal client Windows user, run create-desktop-shortcut.ps1 -PackageRoot C:\ITDMS. It creates ITDMS.lnk without elevation or execution-policy bypass. Its hidden launcher checks API/database and web readiness, opens the browser only when ready, and shows an operational message otherwise; it never starts duplicate processes. Normal use needs no editor or npm dev command.
9. Execute CLIENT_UAT_CHECKLIST.md, including separately authorized reboot and service recovery. Actual client PC acceptance is still required. See START_STOP_TROUBLESHOOTING.md and BACKUP_RESTORE_CLIENT.md.

The package does not install PostgreSQL automatically. A Git clone alone also requires dependency installation/builds and privately supplied official workbooks. Approved originals are included only in the private package.

Local service rehearsal passed on December 8 using separate test ports/database/folders and virtual accounts. For a PostgreSQL service configured with an approved NT SERVICE identity, omit the password parameter entirely; an empty string was rejected with Windows error 1057. Do not substitute LocalSystem to bypass an identity failure. Actual client service installation and reboot remain acceptance gates.
