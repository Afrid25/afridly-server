# Server steps

One folder per step. Do them in order. Tick a step only when its tests pass and the owner agrees.

| Done | Step | Folder | Result |
|---|---|---|---|
| [ ] | 01 | [setup](01-setup/README.md) | Server runs, database connected |
| [ ] | 02 | [contact](02-contact/README.md) | Messages are saved |
| [ ] | 03 | [newsletter](03-newsletter/README.md) | Subscribe, confirm, unsubscribe |
| [ ] | 04 | [email worker](04-email-worker/README.md) | Emails with retries, printed in the terminal |
| [ ] | 05 | [real email and security](05-real-email-and-security/README.md) | Real emails |

Then continue with step 06 in `afridly-client/docs/build-plan.md`.

Facts used by many steps: [architecture](architecture.md), [API](api.md), [data model](data-model.md), [security](security.md).

## Prompt for Claude Code

Open the `Afridly.com` folder. New session per step. Change the folder name each time.

```text
Read AGENTS.md and DECISIONS.md, then afridly-server/docs/02-contact/README.md
and only the docs its "Read first" line names.
Do only this step. First list the files you will create or change and wait for my OK.
After building, run lint and tests, show the results, explain the logic in simple Bangla,
tick the step in build-plan.md, and stop.
```
