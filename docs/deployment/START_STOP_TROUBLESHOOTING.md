# Start, stop and troubleshooting

Daily use: open the ITDMS desktop shortcut. It opens the default browser after readiness checks. No duplicate process or privilege elevation is attempted.

Client IT services: start PostgreSQL, ITDMS-API, then ITDMS-Web; stop Web then API, and PostgreSQL only with separate authorization after all clients/writers are quiescent. Check services' dedicated virtual identities, automatic startup, dependencies, restart delay, config read permissions and storage/log write permissions. NSSM rotates logs under the installation logs directory.

Manual authorized rehearsal (not proof of automatic Windows startup):
```powershell
& C:\ITDMS\app\scripts\windows\start-itdms-production.ps1 -PackageRoot C:\ITDMS
& C:\ITDMS\app\scripts\windows\launch-client.ps1 -PackageRoot C:\ITDMS -CheckOnly
& C:\ITDMS\app\scripts\windows\stop-itdms-production.ps1 -PackageRoot C:\ITDMS
```
Manual start reads installed ports, binds loopback, refuses occupied ports, checks both services and records process identities. Stop verifies PID, creation time and command path before stopping its own processes. Never run manual startup while registered services are active. Do not stop unrelated node/PostgreSQL processes.

If unavailable: inspect logs/api.stderr.log and logs/web.stderr.log (or NSSM service logs), then PostgreSQL readiness, port collisions, config values/ACLs and workbook hashes. Do not share credentials or full environment files. Template errors require approved originals at the configured absolute paths. Readiness errors are not permission to reset a database.

Upgrade: quiesce writes/jobs; create and restore-verify DB+attachments backup; assemble a NEW release; preserve config/data/backups outside app replacement; review schema changes separately; approve service path/config change; verify login, totals, documents and exports before reopening writes. Retain previous release and backup. A code rollback does not undo database changes; use reviewed forward repair or a NEW restore target with separately approved cutover. Never discard post-backup writes or overwrite the existing database.
