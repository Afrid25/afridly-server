# Server 03: newsletter

**Goal.** Only a person who owns the address can subscribe it, and leaving always works.
**Read first:** [API: newsletter](../api.md#post-apinewslettersubscribe), [data model: subscribers](../data-model.md#subscribers), [tokens](../security.md#tokens).
**Needs:** 02. New env name: `TOKEN_SECRET`.

## Logic

1. Subscribe always gives the same 202, so nobody can find out who is subscribed.
2. A new or returning address becomes `pending` with a new `requestId`. At most one confirm email per 10 minutes.
3. Confirm changes `pending` to `active` and removes `expiresAt`.
4. Unsubscribe works from any state and can be repeated. It also cancels a waiting confirm email.
5. A state change is one database update that includes the expected current state.

## Files

`src/utils/tokens.js`, and `src/module/newsletter/` with `validation.js`, `model.js`, `service.js`, `controller.js`, `route.js`.

Then add to `src/app.js`: `app.use('/api/newsletter', newsletterRouter)`.

## Steps

**S03.1** Tokens with `jose`, with tests. Commit: `add signed links for newsletter emails`

**S03.2** Subscribe. Commit: `let visitors subscribe without showing who is on the list`

**S03.3** Confirm and unsubscribe. Commit: `confirm and stop subscriptions with signed links`

## How to test

- Every row of the state tables in `api.md`.
- A confirm token fails on unsubscribe, and after 48 hours.
- After confirming, `expiresAt` is gone from the record.
- New, pending and active addresses all get the same answer.

## Do not

- Do not confirm or unsubscribe on a GET request. Email scanners open links.
- Do not store a token.
