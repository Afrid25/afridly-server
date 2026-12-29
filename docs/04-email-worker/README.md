# Server 04: email worker

**Goal.** Every saved message leads to an email, even if the first try fails.
**Read first:** [architecture: delivery worker](../architecture.md#delivery-worker).
**Needs:** 02, 03. New env names: `EMAIL_MODE`, `MAIL_FROM`, `CONTACT_TO`.

## Logic

1. Run right after a save and every 60 seconds.
2. Claim one record in one database step, then send, then mark it.
3. Failure: wait 1 min, 5 min, 30 min, 2 h, 12 h. After the 6th failed try: `failed`, and log the record ID.
4. In `console` mode the email is printed. Production must refuse to start in this mode.

## Files

| File | Job |
|---|---|
| `src/module/email/templates.js` | Text of the two emails |
| `src/module/email/sendEmail.js` | Picks console or Resend |
| `src/module/email/worker.js` | Claim, send, retry |

`index.js` starts the worker after the database is connected, and stops it on shutdown.

## Steps

**S04.1** Templates and console sending. Commit: `add contact and confirm email texts`

**S04.2** Worker. Commit: `send waiting emails in the background with retries`

## How to test

- Make sending fail: the record stays and is tried again at the right time.
- Two workers at once: one email.
- A record stuck in `sending` is taken again after its lock ends.
- 6th failure: `failed`.
- `npm run dev`, subscribe, and use the links printed in the terminal.

## Do not

- Do not send email inside the contact or newsletter controller.
- Do not log the email text outside `console` mode.
