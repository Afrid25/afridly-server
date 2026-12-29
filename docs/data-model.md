# Data model

Two collections. Store only what is needed. Do not store IP addresses or browser details.

## Shared `delivery` fields

| Field | Type | Note |
|---|---|---|
| `status` | `pending`, `sending`, `sent`, `failed` | |
| `attempts` | number | starts at 0 |
| `nextAttemptAt` | date | when to try next |
| `lockedUntil` | date or null | stops two workers taking one record |
| `lastError` | short text or null | no personal data |
| `sentAt` | date or null | |

It sits inside each record, so saving the message and queueing its email is one write. Neither can happen without the other.

## `contact_messages`

| Field | Type |
|---|---|
| `submissionId` | text, unique |
| `name`, `email`, `message` | text |
| `organization` | text or null |
| `topic` | `project`, `product`, `other` |
| `delivery` | see above |
| `createdAt` | date |
| `expiresAt` | date, `createdAt` + 24 months (O6) |

Indexes: `submissionId` unique; `delivery.status` + `delivery.nextAttemptAt`; `expiresAt` TTL (MongoDB deletes the record after that date).

## `subscribers`

| Field | Type | Note |
|---|---|---|
| `email` | text, unique | lower case |
| `status` | `pending`, `active`, `unsubscribed` | |
| `requestId` | UUID | new for each confirm email |
| `lastRequestedAt` | date | for the 10 minute rule |
| `delivery` | see above | confirm email |
| `confirmedAt`, `unsubscribedAt` | date or null | proof of consent |
| `expiresAt` | date, only while `pending` | 7 days after the last request |
| `createdAt` | date | |

Indexes: `email` unique; `requestId` unique (confirm searches by it); `delivery.status` + `delivery.nextAttemptAt`; `expiresAt` TTL.

```text
(none) > pending > active > unsubscribed > pending ...
             \________________^
```

- Setting `active` or `unsubscribed` must **remove** `expiresAt`, or MongoDB will delete the record.
- Unsubscribing while a confirm email is waiting also cancels that email.
- Two requests at once for a new email: the unique index stops the second. Treat that error as success (202).

## How long data stays

| Data | Kept |
|---|---|
| Contact messages | 24 months (O6) |
| Unconfirmed emails | 7 days |
| Active subscribers | Until they unsubscribe |
| Unsubscribed emails | Kept, so they are not emailed by mistake. Deleted on request |

The privacy page must say the same. If this table changes, change that page too.

## Rules

- Mongoose `strict` stays on. Never pass a request body straight into a query or an update; use the checked Zod result.
- Build indexes with a script (`npm run db:indexes`), not automatically in production.
- Separate databases for development and production.
