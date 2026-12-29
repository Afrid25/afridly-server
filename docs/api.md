# API

The browser calls `/api/<path>` on the website. The website's forwarder calls the same `/api/<path>` here. All bodies are JSON.

If this file changes, change `afridly-client/src/lib/schemas.js` at the same time. The two apps are separate repositories, so that means one commit in each.

## Headers, except for health

| Header | Meaning |
|---|---|
| `x-internal-key` | Must match `INTERNAL_API_KEY`, else 401 |
| `x-client-ip` | Visitor IP, used only for rate limits. Trusted only because the key was checked first |

## Response shape

```json
{ "success": true, "data": { "received": true } }
```

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the form.",
    "fields": { "email": "Enter a valid email address, like name@example.com." }
  }
}
```

`fields` appears only with `VALIDATION_ERROR`. Error texts per field are in client `pages.md`.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | A field is wrong, or the body cannot be read |
| 400 | `INVALID_TOKEN` | Link is wrong, expired or no longer valid |
| 401 | `UNAUTHORIZED` | Secret key missing or wrong |
| 404 | `NOT_FOUND` | No such route |
| 413 | `PAYLOAD_TOO_LARGE` | Over 20 KB |
| 429 | `TOO_MANY_REQUESTS` | Too many requests, with `retry-after` |
| 500 | `SERVER_ERROR` | Anything unexpected. No details shown |
| 503 | `SERVICE_UNAVAILABLE` | The database is not connected (health only) |

The client forwarder itself can also return 403 `FORBIDDEN` and 502 `SERVICE_UNAVAILABLE`.

## `GET /api/health`

No key. 200 `{ "success": true, "data": { "status": "ok" } }` when the database is connected, else 503.

## `POST /api/contact`

| Field | Rule |
|---|---|
| `submissionId` | UUID, required |
| `name` | trimmed, 2 to 80 |
| `email` | trimmed, lower case, valid, max 254 |
| `organization` | optional, trimmed, max 120 |
| `topic` | `project`, `product` or `other` |
| `message` | trimmed, 20 to 3000 |
| `website` | hidden trap, optional |

- New: save, then 201 `data: { "received": true }`, then start the email.
- Same `submissionId` again: 200 with the same body. Nothing saved, nothing sent.
- `website` filled: 201 with the same body. Nothing saved.

## `POST /api/newsletter/subscribe`

Body: `email`, and the trap `website`. Always 202 `data: { "received": true }` for valid input, whatever the state.

| Current state | What happens |
|---|---|
| Not found | Create `pending`, send confirm email |
| `pending` | New confirm email, at most one per 10 minutes |
| `active` | Nothing |
| `unsubscribed` | Back to `pending`, new confirm email, same 10 minute rule |

## `POST /api/newsletter/confirm`

Body: `token`. Success: 200 `data: { "status": "active" }`.

| State | Answer |
|---|---|
| `pending` | Set `active` |
| `active` | 200, nothing changes |
| `unsubscribed`, or not found | 400 `INVALID_TOKEN` |

The confirm link carries the `requestId` of one request. A newer request gets a new `requestId`, so the link in an older email stops working: 400 `INVALID_TOKEN`. The link in the newest email works.

For both token routes, a missing or empty `token` is 400 `VALIDATION_ERROR` with `fields.token`: "This link no longer works."

## `POST /api/newsletter/unsubscribe`

Body: `token`. Success: 200 `data: { "status": "unsubscribed" }`. Works from any state and can be repeated. A valid token whose record was deleted also gets 200. This token never expires.
