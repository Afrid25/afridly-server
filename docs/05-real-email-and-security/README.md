# Server 05: real email and security check

**Goal.** Real emails arrive, and every point in `security.md` is true.
**Read first:** [security](../security.md).
**Needs:** 04, a Resend account, O2. New env name: `RESEND_API_KEY`.

## Logic

1. Send with an idempotency key, so a repeated try does not send twice. Check the option name in Resend's current docs.
2. Without a verified domain, Resend's test sender should deliver only to your own account address. That is enough here. Confirm in their docs.
3. `reply-to` of a contact email is the visitor.

## Files

`src/module/email/sendEmail.js`, `src/config/env.js`, and `scripts/build-indexes.js` (run with `npm run db:indexes`).

## Steps

**S05.1** Commit: `send real email through resend`

**S05.2** Commit: `add script to build database indexes`

**S05.3** Fix what the security list shows. One commit per fix, named after the fix.

## How to test

- A test message reaches your inbox, and Reply goes to the visitor's address.
- Logs hold no name, email, message, token or key.

## Do not

- Do not start step 06 with an unchecked security point, unless the owner agrees.
