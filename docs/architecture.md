# Server architecture

## Job

Receive the website's forms, check them, store them, and send email reliably. Nothing else in version 1.

```text
Browser > afridly-client /api/* > afridly-server /api/* > MongoDB
                                         |
                                         +> delivery worker > Resend
```

Main promise: **a message is saved before any email is tried.** If email is down, no message is lost, and the worker tries again.

## Stack

Node 22 or newer, JavaScript with ES modules (`"type": "module"`, imports end in `.js`). There is no build step.

| Package | Job | First used |
|---|---|---|
| `express` | HTTP server and routes | Step 1 |
| `mongoose` | MongoDB | Step 1 |
| `dotenv` | Loads `.env`, only in `src/config/env.js` | Step 1 |
| `zod` | Checks env values and every request body | Step 1 |
| `helmet` | Safe response headers | Step 1 |
| `cors` | Lets only `SITE_URL` read answers in a browser | Step 1 |
| `pino` | Logs | Step 1 |
| `express-rate-limit` | Limits per visitor | Step 2 |
| `jose` | Signs and checks newsletter link tokens; later, login if needed | Step 3 |
| `resend` | Sends email | Step 5 |

Development only: `vitest`, `supertest`, `mongodb-memory-server`, `eslint`, `@eslint/js`, `globals`.

`cors` is a second layer, not the protection. It only affects browsers; the secret key is what stops direct calls.

## Folder structure

Modular: one folder per feature. Same shape as the owner's CaterPro server.

```text
afridly-server/
├── index.js                    # connect to the database, start listening
├── docs/                        # one folder per step
├── tests/
└── src/
    ├── app.js                   # puts everything together, does not listen
    ├── config/                  # env.js, db.js
    ├── middleware/              # checkInternalKey, errorHandler, validate, limitRequests
    ├── module/
    │   ├── contact/             # route, controller, service, model, validation
    │   ├── newsletter/          # route, controller, service, model, validation
    │   └── email/               # templates, sendEmail, worker
    └── utils/                   # AppError, sendSuccess, logger, tokens, emailField, deliverySchema
```

A request walks through a module in this order:

| File | Does | Never does |
|---|---|---|
| `route.js` | Address, limit, validate, controller | Logic |
| `validation.js` | Zod rules and error texts | Database work |
| `controller.js` | Reads `req.valid`, calls the service, sends the answer | Business rules |
| `service.js` | Business rules | Touch `req` or `res` |
| `model.js` | Fields and indexes | Send email |

Rules:

- A new feature is a new folder in `module/` and one line in `app.js`.
- A module uses another module only through its `service.js`. The `email` module has no service: use `templates.js` and `worker.js`.
- Something used by two or more modules goes to `utils/` or `middleware/`.
- Functions stay under 50 lines. Split a file when it does two jobs.
- Style: no semicolons, single quotes, named exports.

## Request order in `app.js`

1. `helmet`, then `cors` for `SITE_URL`
2. `GET /api/health` (open)
3. Secret key check for everything else under `/api`
4. JSON parser, 20 KB limit
5. Module router: rate limit, validate, controller
6. Not found, then error handler

Express 5 passes errors from async code to the error handler by itself. No wrapper is needed.

## Delivery worker

Runs inside the server process: once right after a save, and every 60 seconds. It uses the `delivery` fields in `data-model.md`.

1. Claim one record in a single database step (`findOneAndUpdate`): `pending` and due, or `sending` with an expired lock. Set `sending`, add 1 to `attempts`, lock for 2 minutes.
2. Send with an idempotency key, so a repeated try does not send twice: `contact/<id>` or `confirm/<requestId>`.
3. Success: `sent`. Failure: back to `pending` and wait 1 min, 5 min, 30 min, 2 h, 12 h.
4. After the 6th failed try: `failed`, and log an error with the record ID.

Each module adds its own records with `addEmailQueue` in its `service.js`, so the worker does not know the modules. Subscribers are taken only while `pending`: unsubscribing cancels a waiting email, but not one being sent.

The visitor's answer never waits for email. The server must be always on (turn off app sleeping on Railway), or waiting emails are delayed.

## Email modes

| `EMAIL_MODE` | Behaviour |
|---|---|
| `console` | Prints the email, including links. Development only |
| `resend` | Sends real email |

With `NODE_ENV=production` and `EMAIL_MODE=console`, the server must refuse to start.

| Email | To | Content |
|---|---|---|
| New contact message | `CONTACT_TO` | Plain text with all fields. `reply-to` is the visitor |
| Confirm subscription | Subscriber | Confirm link (48 hours), unsubscribe link, "If you did not ask for this, ignore it." |

There is no automatic reply to a contact message (decision A12).

## Environment variables

| Name | Example | Secret |
|---|---|---|
| `NODE_ENV` | `development` | No |
| `PORT` | `4000` | No |
| `MONGODB_URI` | Atlas connection string | **Yes** |
| `INTERNAL_API_KEY` | same as the client | **Yes** |
| `TOKEN_SECRET` | different from the key above | **Yes** |
| `SITE_URL` | `http://localhost:3000` | No |
| `EMAIL_MODE` | `console` | No |
| `RESEND_API_KEY` | needed in `resend` mode | **Yes** |
| `MAIL_FROM` | `Afridly <hello@your-domain>` | No |
| `CONTACT_TO` | the owner's address | No |

Make each secret in Git Bash: `openssl rand -hex 32`. If a value is missing or wrong, stop at start and name the variable, not its value.

## Later

| Feature | When | Note |
|---|---|---|
| Login and roles | A second person needs access | New `user` module, checks on the server |
| Admin screen for messages | Email and Atlas are no longer enough | Needs login first |
| Newsletter sending | There is real news and real subscribers | Unsubscribe link and one-click header in every email |
| Shared rate limit store | More than one server instance | The memory store counts per instance |
