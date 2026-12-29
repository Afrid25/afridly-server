# Server 01: setup

**Goal.** The server starts, connects to MongoDB, refuses calls without the key, and answers every error in one shape.
**Read first:** [architecture](../architecture.md).
**Needs:** a MongoDB Atlas connection string, kept only in `.env`.

Packages and scripts are already installed. Look at what exists before adding anything, and do not install again.

## Order to write the files

Each file needs only the ones above it.

| # | File | Job |
|---|---|---|
| 1 | `.env` | Values for this computer. Never in git |
| 2 | `src/config/env.js` | Reads `.env`, checks it, stops with the wrong names |
| 3 | `src/config/db.js` | Connects to MongoDB |
| 4 | `src/utils/logger.js` | Logs |
| 5 | `src/utils/AppError.js` | An error we throw on purpose |
| 6 | `src/utils/sendSuccess.js` | One shape for every good answer |
| 7 | `src/middleware/checkInternalKey.js` | Refuses calls without our key |
| 8 | `src/middleware/errorHandler.js` | One shape for every bad answer |
| 9 | `src/app.js` | Puts the parts together, in order |
| 10 | `index.js` | Connects, then starts listening |
| 11 | `eslint.config.js`, `vitest.config.js`, `tests/app.test.js` | Checks |

## Commands

In `afridly-server`:

```bash
npm pkg set main=index.js scripts.dev="node --watch index.js" scripts.start="node index.js"
mkdir -p src/config src/middleware src/module src/utils tests
```

Make the key with `openssl rand -hex 32`.

## Files

`.env` (put the same names without values in `.env.example`)

```text
PORT=4000
MONGODB_URI=
SITE_URL=http://localhost:3000
INTERNAL_API_KEY=
```

`src/config/env.js`

```js
import 'dotenv/config'
import { z } from 'zod'

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  SITE_URL: z.url().transform((value) => new URL(value).origin),
  INTERNAL_API_KEY: z.string().min(32),
})

const result = schema.safeParse(process.env)

if (!result.success) {
  // Names only. A value must never reach a log.
  const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))]
  throw new Error(`Missing or wrong env values: ${names.join(', ')}`)
}

export const env = Object.freeze(result.data)
```

`src/config/db.js`

```js
import mongoose from 'mongoose'
import { env } from './env.js'

const SERVER_SELECTION_TIMEOUT_MS = 5000

export function connectDB() {
  return mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
    autoIndex: env.NODE_ENV !== 'production',
  })
}

export function isDBConnected() {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected
}
```

`src/utils/logger.js`

```js
import pino from 'pino'

export const logger = pino()
```

`src/utils/AppError.js`

```js
// The only error thrown on purpose. Its message is safe to show to the visitor.
export class AppError extends Error {
  constructor(status, code, message, fields) {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}
```

`src/utils/sendSuccess.js`

```js
export function sendSuccess(res, data, { status = 200 } = {}) {
  res.status(status).json({ success: true, data })
}
```

`src/middleware/checkInternalKey.js`

```js
import { createHash, timingSafeEqual } from 'node:crypto'
import { env } from '../config/env.js'
import { AppError } from '../utils/AppError.js'

// Hashing gives both values the same length, which timingSafeEqual needs.
const hash = (value) => createHash('sha256').update(value).digest()
const expected = hash(env.INTERNAL_API_KEY)

export function checkInternalKey(req, res, next) {
  const given = hash(req.get('x-internal-key') ?? '')
  if (!timingSafeEqual(given, expected)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Not allowed.')
  }
  next()
}
```

`src/middleware/errorHandler.js`

```js
import { AppError } from '../utils/AppError.js'
import { logger } from '../utils/logger.js'

function toAppError(error) {
  if (error instanceof AppError) return error
  if (error?.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request is too large.')
  }
  // Broken JSON or a broken address, reported by Express itself.
  if (error?.status >= 400 && error.status < 500) {
    return new AppError(400, 'VALIDATION_ERROR', 'The request could not be read.')
  }
  return new AppError(500, 'SERVER_ERROR', 'Something went wrong. Please try again.')
}

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', 'This address does not exist.'))
}

// Express knows an error handler by its four parameters, so next must stay.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error)

  const { status, code, message, fields } = toAppError(error)

  if (status >= 500) {
    // The stack helps us. The message can hold visitor data, so it is not logged.
    const stack = error?.stack?.split('\n').filter((line) => line.trim().startsWith('at '))
    logger.error({ name: error?.name, method: req.method, path: req.path, stack }, 'Request failed')
  }

  res.status(status).json({ success: false, error: { code, message, ...(fields && { fields }) } })
}
```

`src/app.js`

```js
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { isDBConnected } from './config/db.js'
import { env } from './config/env.js'
import { checkInternalKey } from './middleware/checkInternalKey.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { AppError } from './utils/AppError.js'
import { sendSuccess } from './utils/sendSuccess.js'

const app = express()

app.use(helmet())
app.use(cors({ origin: [env.SITE_URL] }))

app.get('/api/health', (req, res) => {
  if (!isDBConnected()) {
    throw new AppError(503, 'SERVICE_UNAVAILABLE', 'The database is not connected.')
  }
  sendSuccess(res, { status: 'ok' })
})

app.use('/api', checkInternalKey)
app.use(express.json({ limit: '20kb' }))

// Modules are added here, one line each:
// app.use('/api/contact', contactRouter)

app.use(notFoundHandler)
app.use(errorHandler)

export default app
```

`index.js`

```js
import app from './src/app.js'
import { connectDB } from './src/config/db.js'
import { env } from './src/config/env.js'
import { logger } from './src/utils/logger.js'

try {
  await connectDB()
} catch (error) {
  logger.error({ name: error.name }, 'Could not connect to MongoDB')
  process.exit(1)
}

app.listen(env.PORT, (error) => {
  if (error) throw error
  logger.info(`Afridly API is running on port ${env.PORT}`)
})
```

`eslint.config.js`

```js
import js from "@eslint/js";
import globals from "globals";

export default [
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
];
```

`vitest.config.js`

```js
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
      SITE_URL: 'http://localhost:3000',
      INTERNAL_API_KEY: 'test-key-test-key-test-key-test-key',
    },
  },
})
```

`tests/app.test.js`

```js
import request from 'supertest'
import { expect, test } from 'vitest'
import app from '../src/app.js'

const KEY = 'test-key-test-key-test-key-test-key'

test('says so when the database is not connected', async () => {
  const res = await request(app).get('/api/health')
  expect(res.status).toBe(503)
  expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE')
})

test('refuses a request without the key', async () => {
  const res = await request(app).post('/api/anything')
  expect(res.status).toBe(401)
})

test('answers 404 for an unknown address', async () => {
  const res = await request(app).post('/api/anything').set('x-internal-key', KEY)
  expect(res.status).toBe(404)
  expect(res.body).toEqual({
    success: false,
    error: { code: 'NOT_FOUND', message: 'This address does not exist.' },
  })
})

test('answers 400 for broken JSON', async () => {
  const res = await request(app).post('/api/anything')
    .set('x-internal-key', KEY).set('content-type', 'application/json').send('{bad')
  expect(res.status).toBe(400)
})
```

## Steps

**S01.1** `.env.example`, `src/config/env.js`, `eslint.config.js`. Commit: `check env values when the server starts`

**S01.2** `src/utils/logger.js`, `src/config/db.js`. Commit: `connect mongoose and add logging`

**S01.3** The other `utils` and `middleware` files, `src/app.js`, `index.js`. Commit: `add express app with key check and shared error responses`

**S01.4** `vitest.config.js`, `tests/app.test.js`. Commit: `test the health route, key check and errors`

## How to test

- `npm run lint` and `npm test` pass.
- `npm run dev`, then open `http://localhost:4000/api/health`: `{"success":true,"data":{"status":"ok"}}`.
- Remove a name from `.env`: the server stops and names it, without its value.
- `curl -X POST http://localhost:4000/api/x`: 401 `UNAUTHORIZED`.

## Do not

- Do not move the health route below the key check. Hosting must be able to call it.
- Do not log a request body.
