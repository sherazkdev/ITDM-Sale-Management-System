# Global Search and Dashboard verification

Global Search binds search terms to its PostgreSQL queries. A Windows-initialized WIN1252 database rejected Urdu and emoji with SQLSTATE 22P05 while processing UTF-8 parameters. Embedded test databases use UTF-8 explicitly. On a legacy database, the search API returns a validation error when PostgreSQL rejects UTF-8 input that the database cannot represent. Other database errors retain the existing error handling. Existing databases keep their encoding and records.

The Windows preview reproduced a Turbopack error while writing the Dashboard server source map. A clean Webpack preview compiled the same Dashboard and served it successfully. The standard development script uses Next.js 15's Webpack mode. The production build command and Dashboard components remain the same. Turbopack remains available as a development opt-in via `npm run dev --workspace @itdms/web -- --turbopack` for environments where it compiles reliably.
