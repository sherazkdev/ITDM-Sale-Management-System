# Client backup and recovery

Before first production use, client IT names the backup/recovery owner and approves schedule, Windows timezone, retention, RPO/RTO, encrypted off-machine destination and key custody. No default schedule, destructive pruning, encryption or external upload is silently enabled. gzip/tar is not encryption.

Quiesce application writes/jobs for a consistent DB/file cut point. With matching PostgreSQL utilities on PATH:
```powershell
& C:\ITDMS\app\scripts\windows\run-scheduled-backup.ps1 -RepoRoot C:\ITDMS\app -EnvFile C:\ITDMS\config\api.env -IncludeStorage
```
Check nonzero exits, persistent logs and a fresh backup_complete event. Preserve failed sets for diagnosis. Hash SQL, storage tar.gz and JSON manifest with Get-FileHash -Algorithm SHA256; record hashes separately. Preserve every existing backup. The runtime DB account can dump tables and migration history but cannot migrate.

Native isolated restore (no Docker): set ITDMS_RESTORE_ADMIN_URL privately for the approved loopback postgres maintenance database. Never print it. Set ITDMS_RESTORE_RUNTIME_ROLE to the explicitly approved existing restricted application role; create/provision that role separately if recovering onto another cluster. The helper rejects privileged/missing roles and grants runtime DML on the NEW target only. Pass the verified plain SQL archive and attachment tar.gz with independently recorded SHA256 values:
```text
C:\ITDMS\runtime\node.exe C:\ITDMS\app\scripts\windows\restore-client.mjs <backup.sql> <SQL-SHA256> <storage.tar.gz> <STORAGE-SHA256> itdms_restore_unique C:\ITDMS-Recovery-Unique
```
The helper refuses an existing database/storage folder, mismatched hashes, remote target and unsafe archive paths. It preserves failed targets rather than cleaning up. Compare table counts, business financial totals, permissions and EVERY attachment hash; start a separately configured API against the restored database and perform authenticated reads/exports. Do not cut over until approved. Clear temporary owner credentials from the process environment afterwards.

Weekly registration: preview register-weekly-backup.example.ps1 first. Only after client approval supply -Register, -Day, -Time HH:mm, -ExpectedTimeZoneId and an authorized -RunAsUser. Verify the account can run while logged out and access config/tools/backups. No task is registered by package installation. Monitor LastTaskResult, log freshness, disk space and off-machine-copy failures; test restore periodically under the approved policy.
