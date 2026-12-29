# Server steps

One folder per step. The order is in `/PROGRESS.md`. What is done is in `/PROGRESS.md`.

| Step | Folder | Result |
|---|---|---|
| S01 | [setup](01-setup/README.md) | Server runs, database connected |
| S02 | [contact](02-contact/README.md) | Messages are saved |
| S03 | [newsletter](03-newsletter/README.md) | Subscribe, confirm, unsubscribe |
| S04 | [email worker](04-email-worker/README.md) | Emails with retries, printed in the terminal |
| S05 | [real email and security](05-real-email-and-security/README.md) | Real emails |

Then continue with step 06 in `afridly-client/docs/build-plan.md`.

Facts used by many steps: [architecture](architecture.md), [API](api.md), [data model](data-model.md), [security](security.md).

## Prompt for Claude Code

Open the `Afridly.com` folder. New session per folder. The working method is in `AGENTS.md`, so the prompt can be short.

```text
Read AGENTS.md, PROGRESS.md and DECISIONS.md, then do folder S01 (afridly-server/docs/01-setup).
```
