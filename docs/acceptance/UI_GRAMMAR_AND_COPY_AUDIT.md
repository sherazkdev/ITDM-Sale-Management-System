# UI copy audit - December 6, 2026

Scope: source review of shared form hints, navigation/error components and module pages requested by the client. Targeted browser inspection covered the five affected registers, contract edit, asset create/history, search, finance and permission behavior. This is not a claim of exhaustive authenticated live copy acceptance across every dialog.

| Area / file under apps/web/src | Correction |
|---|---|
| components/common/ListLoadBoundary.tsx; five register workflows | Clear load failure, Retry, session/permission/rate-limit guidance and request reference; failed load no longer presented as zero records. |
| lib/api/client.ts | Invalid envelopes/lists produce recoverable messages instead of TypeErrors; validation detail preserved. |
| app/(app)/vendors/page.tsx | Plain supplier/contact description; search hint accurately lists supported name, registration, supplier-code and contact-person fields. No unsupported phone-search promise. |
| components/orders/OrderList.tsx | Consistent Purchase Orders title; LVO-specific number heading, search hint and status-filter accessible label. Separate workflows preserved. |
| app/(auth)/login/page.tsx | Removed implementation jargon/localStorage discussion and provisional decision code; clear account access/shared-computer guidance. |
| components/shell/ServiceUnavailableBanner.tsx | Removed incorrect instruction for all users to start Express on port3000; connection/refresh/admin guidance works for hosted and Windows installations. |
| app/(app)/admin/page.tsx | Plain account/role description and grammatical role-update failure. Role behavior unchanged. |
| app/(app)/dashboard/page.tsx | Removed internal decision code; explains actual date-filter scope without future API plans. |
| app/(app)/reports/page.tsx | User-facing Excel/CSV/PDF preview/download description instead of JSON/API terminology. |
| app/(app)/notifications/page.tsx | Explains scheduled expiry checks without backend-job jargon; no reminder policy change. |
| maintenance/[id] and software-licenses/[id] pages | Specific maintenance update/completion wording and readable renewal failure. No invented renewal approval. |
| lib/form-field-hints.ts | Manufacturer's serial number, financial-year association and employee directory wording. |
| API official workbook export | Missing-template message directs user to administrator without exposing filesystem location; source-tested, runtime pending. |

Employee, inventory, issuance/return, asset history, contract/invoice/budget, documents, global search, settings and help source text was sampled alongside shared copy. Existing approved business terms, labels in official source workbooks, database/API identifiers and financial rules remain unchanged. Microsoft Excel desktop print fidelity and remaining live dialogs NOT RUN; no blanket spelling-completeness claim. Some existing concise legacy labels remain unchanged to avoid unnecessary churn.

Evidence: webBuild5 production build, web typecheck/lint,18 focused web tests and19/20 targeted browser results (failed export is missing runtime templates, not a copy regression). Local changes only. Browser fault injection is UI error-handling evidence, not proof of successful live schema recovery.
