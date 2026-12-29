# Server 02: contact

**Goal.** A contact message is checked and saved exactly once.
**Read first:** [API: contact](../api.md#post-apicontact), [data model](../data-model.md).
**Needs:** 01.

## Logic

1. Order for a request: rate limit, `validate`, controller, service.
2. If `website` has text, it is a bot: answer 201 and save nothing.
3. If the `submissionId` is already saved, answer 200 and save nothing.
4. Two equal requests at the same moment: the unique index stops the second. Catch error code 11000 and answer 200.
5. Save with `delivery.status: 'pending'`. Step 04 sends the email. The visitor never waits for it.

## Files

| File | Job |
|---|---|
| `src/middleware/validate.js` | Runs a Zod schema, puts clean values in `req.valid.body` |
| `src/middleware/limitRequests.js` | `limitRequests(max)` with `express-rate-limit`, see [security](../security.md) |
| `src/utils/deliverySchema.js` | The shared `delivery` fields |
| `src/module/contact/validation.js` | Zod rules and error texts |
| `src/module/contact/model.js` | Fields and indexes |
| `src/module/contact/service.js` | Save once, tell new from repeated |
| `src/module/contact/controller.js` | Calls the service, sends the answer |
| `src/module/contact/route.js` | `POST /` with limit, validate, controller |

Then add to `src/app.js`: `app.use('/api/contact', contactRouter)`.

## Steps

**S02.1** `validate`, `limitRequests`, with tests. Commit: `add request validation and rate limits`

**S02.2** `deliverySchema`, contact `validation` and `model`. Commit: `add contact message model and rules`

**S02.3** Contact `service`, `controller`, `route`, with tests. Commit: `save each contact message once`

## How to test

- Good message: 201 and one record.
- Each wrong field: 400 with its own text in `fields`.
- Same `submissionId` twice, also at the same moment: one record.
- `website` filled: 201 and no record.
- 11th request in one hour from one IP: 429 with `Retry-After`.

## Do not

- Do not save the IP address.
- Do not pass `req.body` to the model. Use `req.valid.body`.
