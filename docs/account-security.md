# Streakly account security plan

Keep passwords, recovery codes and API keys in a password manager or the deployment secret store. Never enter them in Streakly notes, task titles or imported data. Sign-in uses a salted password hash, a hashed session token, an HttpOnly cookie, Secure on production HTTPS, and CSRF protection. Successful sign-in replaces a prior session token presented for the same account.

## MFA implementation plan

Add WebAuthn passkeys with a stable relying-party ID on the production HTTPS domain. Require recent sign-in to enroll or remove a passkey. Bind challenges to the account or pending sign-in, expire them quickly, and allow one use. Validate the origin and user verification before issuing a session. Keep passkey credential metadata in auth storage outside workspace exports.

Provide account recovery through verified email and a spare registered passkey. Keep recovery codes out of Streakly storage. Exercise enrollment, loss of one passkey, replay rejection, revocation, mobile sign-in and recovery with test accounts before enabling MFA on live accounts.

## Backup checks

Keep encrypted database backups with access separate from the production app. Test restore into an isolated database, verify sign-in and owner isolation, then verify ledger totals and plan progress. Workspace exports should contain workspace records only. Check export and diagnostic outputs for authentication data before rollout. Use Import & export preview to review a personal backup without replacing the active workspace.
