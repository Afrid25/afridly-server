import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import app from '../src/app.js'
import { Subscriber } from '../src/module/newsletter/model.js'
import { logger } from '../src/utils/logger.js'
import { createToken } from '../src/utils/tokens.js'
import { clearDatabase, startDatabase, stopDatabase } from './helpers/database.js'

const KEY = 'test-key-test-key-test-key-test-key'
const START_TIMEOUT_MS = 60_000
const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const EMAIL = 'person@example.com'
const RECEIVED = { success: true, data: { received: true } }
const INVALID_TOKEN = { success: false, error: { code: 'INVALID_TOKEN', message: 'This link no longer works.' } }
const FRESH_DELIVERY = { status: 'pending', attempts: 0, lockedUntil: null, lastError: null, sentAt: null }

let visitor = 0

beforeAll(startDatabase, START_TIMEOUT_MS)
// A new address for every test, so the limit of one test does not stop another.
beforeEach(() => {
  visitor += 1
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await clearDatabase()
})
afterAll(stopDatabase)

const post = (path, body) => request(app).post(`/api/newsletter/${path}`)
  .set('x-internal-key', KEY).set('x-client-ip', `203.0.113.${visitor}`).send(body)
const subscribe = (changes) => post('subscribe', { email: EMAIL, ...changes })
const findSubscriber = () => Subscriber.findOne({ email: EMAIL }).lean()

function passTime(ms) {
  const now = Date.now()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now + ms)
}

describe('subscribe', () => {
  test('saves a new address as pending, waiting for its email', async () => {
    const res = await subscribe({ email: ' Person@Example.COM ' })
    expect(res.status).toBe(202)
    expect(res.body).toEqual(RECEIVED)

    const saved = await findSubscriber()
    expect(saved).toMatchObject({ status: 'pending', confirmedAt: null, unsubscribedAt: null, delivery: FRESH_DELIVERY })
    expect(saved.delivery.nextAttemptAt).toBeInstanceOf(Date)
    expect(saved.createdAt).toBeInstanceOf(Date)
    expect(saved.requestId).toMatch(/^[0-9a-f-]{36}$/)
    expect(saved.expiresAt - saved.lastRequestedAt).toBe(7 * DAY_MS)
    expect(JSON.stringify(saved)).not.toContain('203.0.113')
  })

  test.each(['pending', 'unsubscribed'])('changes nothing for a %s address within 10 minutes', async (status) => {
    await subscribe()
    await Subscriber.updateOne({ email: EMAIL }, { status })
    const before = await findSubscriber()

    passTime(9 * MINUTE_MS)
    const res = await subscribe()
    expect(res.status).toBe(202)
    expect(res.body).toEqual(RECEIVED)
    expect(await findSubscriber()).toEqual(before)
  })

  test.each(['pending', 'unsubscribed'])('starts a new request for a %s address after 10 minutes', async (status) => {
    await subscribe()
    await Subscriber.updateOne({ email: EMAIL }, {
      $set: { status, 'delivery.status': 'failed', 'delivery.attempts': 6, 'delivery.lastError': 'Error' },
    })
    const before = await findSubscriber()

    passTime(10 * MINUTE_MS)
    const res = await subscribe()
    expect(res.status).toBe(202)
    expect(res.body).toEqual(RECEIVED)

    const after = await findSubscriber()
    expect(after._id).toEqual(before._id)
    expect(after.createdAt).toEqual(before.createdAt)
    expect(after).toMatchObject({ status: 'pending', delivery: FRESH_DELIVERY })
    expect(after.requestId).not.toBe(before.requestId)
    expect(after.expiresAt - after.lastRequestedAt).toBe(7 * DAY_MS)
  })

  test('changes nothing for an active address, but answers the same', async () => {
    await subscribe()
    await Subscriber.updateOne({ email: EMAIL }, { $set: { status: 'active' }, $unset: { expiresAt: 1 } })
    const before = await findSubscriber()

    passTime(DAY_MS)
    const res = await subscribe()
    expect(res.status).toBe(202)
    expect(res.body).toEqual(RECEIVED)
    expect(await findSubscriber()).toEqual(before)
  })

  test('saves one record when equal requests arrive at the same moment', async () => {
    const answers = await Promise.all(Array.from({ length: 5 }, () => subscribe()))
    expect(answers.map((res) => res.status)).toEqual([202, 202, 202, 202, 202])
    expect(await Subscriber.countDocuments()).toBe(1)
  })

  test('answers a bot normally but saves nothing', async () => {
    const res = await subscribe({ website: 'https://spam.example' })
    expect(res.status).toBe(202)
    expect(res.body).toEqual(RECEIVED)
    expect(await Subscriber.countDocuments()).toBe(0)
  })

  test.each([undefined, 'wrong', { $ne: null }])('refuses a wrong address (%o)', async (email) => {
    const res = await subscribe({ email })
    expect(res.status).toBe(400)
    expect(res.body.error.fields).toEqual({ email: 'Enter a valid email address, like name@example.com.' })
    expect(await Subscriber.countDocuments()).toBe(0)
  })

  test('stops the 11th request in one hour', async () => {
    for (let count = 0; count < 10; count += 1) {
      expect((await subscribe()).status).toBe(202)
    }
    expect((await subscribe()).status).toBe(429)
  })

  test('does not claim success or show details when saving fails', async () => {
    const log = vi.spyOn(logger, 'error').mockImplementation(() => {})
    vi.spyOn(Subscriber, 'updateOne').mockRejectedValueOnce(new Error(`secret ${EMAIL}`))

    const res = await subscribe()
    expect(res.status).toBe(500)
    expect(res.body.error).toEqual({ code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.' })
    expect(JSON.stringify(log.mock.calls)).not.toContain(EMAIL)
  })
})

// The same tokens the emails carry.
const createConfirmToken = ({ requestId }) => createToken('confirm', requestId, process.env.TOKEN_SECRET, '48h')
const createUnsubscribeToken = ({ _id }) => createToken('unsubscribe', String(_id), process.env.TOKEN_SECRET)

async function createSubscriber() {
  await subscribe()
  return findSubscriber()
}

describe('confirm', () => {
  test('makes a pending address active and keeps the record', async () => {
    const token = await createConfirmToken(await createSubscriber())
    const res = await post('confirm', { token })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ success: true, data: { status: 'active' } })

    const saved = await findSubscriber()
    expect(saved.status).toBe('active')
    expect(saved.confirmedAt).toBeInstanceOf(Date)
    expect(saved).not.toHaveProperty('expiresAt')
  })

  test('answers the same when pressed again and changes nothing', async () => {
    const token = await createConfirmToken(await createSubscriber())
    await post('confirm', { token })
    const before = await findSubscriber()

    const res = await post('confirm', { token })
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ status: 'active' })
    expect(await findSubscriber()).toEqual(before)
  })

  test('refuses an unsubscribed address', async () => {
    const subscriber = await createSubscriber()
    await post('unsubscribe', { token: await createUnsubscribeToken(subscriber) })

    const res = await post('confirm', { token: await createConfirmToken(subscriber) })
    expect(res.status).toBe(400)
    expect(res.body).toEqual(INVALID_TOKEN)
    expect((await findSubscriber()).status).toBe('unsubscribed')
  })

  test('refuses a deleted record', async () => {
    const token = await createConfirmToken(await createSubscriber())
    await clearDatabase()
    const res = await post('confirm', { token })
    expect(res.status).toBe(400)
    expect(res.body).toEqual(INVALID_TOKEN)
  })

  test('refuses the older link after a newer request, and accepts the newer one', async () => {
    const olderToken = await createConfirmToken(await createSubscriber())
    passTime(10 * MINUTE_MS)
    const newerToken = await createConfirmToken(await createSubscriber())

    const older = await post('confirm', { token: olderToken })
    expect(older.status).toBe(400)
    expect(older.body).toEqual(INVALID_TOKEN)
    expect((await findSubscriber()).status).toBe('pending')

    expect((await post('confirm', { token: newerToken })).status).toBe(200)
    expect((await findSubscriber()).status).toBe('active')
  })

  test('refuses a link older than 48 hours', async () => {
    const token = await createConfirmToken(await createSubscriber())
    passTime(49 * HOUR_MS)
    const res = await post('confirm', { token })
    expect(res.status).toBe(400)
    expect(res.body).toEqual(INVALID_TOKEN)
    expect((await findSubscriber()).status).toBe('pending')
  })
})

describe('unsubscribe', () => {
  test.each(['pending', 'active'])('stops a %s address and keeps the record', async (status) => {
    const subscriber = await createSubscriber()
    if (status === 'active') await post('confirm', { token: await createConfirmToken(subscriber) })

    const res = await post('unsubscribe', { token: await createUnsubscribeToken(subscriber) })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ success: true, data: { status: 'unsubscribed' } })

    const saved = await findSubscriber()
    expect(saved.status).toBe('unsubscribed')
    expect(saved.unsubscribedAt).toBeInstanceOf(Date)
    expect(saved).not.toHaveProperty('expiresAt')
  })

  test('answers the same when pressed again and changes nothing', async () => {
    const token = await createUnsubscribeToken(await createSubscriber())
    await post('unsubscribe', { token })
    const before = await findSubscriber()

    const res = await post('unsubscribe', { token })
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ status: 'unsubscribed' })
    expect(await findSubscriber()).toEqual(before)
  })

  test('answers 200 for a deleted record', async () => {
    const token = await createUnsubscribeToken(await createSubscriber())
    await clearDatabase()
    expect((await post('unsubscribe', { token })).status).toBe(200)
    expect(await Subscriber.countDocuments()).toBe(0)
  })

  test('still works after years', async () => {
    const token = await createUnsubscribeToken(await createSubscriber())
    passTime(3 * 365 * DAY_MS)
    expect((await post('unsubscribe', { token })).status).toBe(200)
    expect((await findSubscriber()).status).toBe('unsubscribed')
  })
})

test('refuses a token on the wrong route', async () => {
  const subscriber = await createSubscriber()
  const confirm = await post('confirm', { token: await createUnsubscribeToken(subscriber) })
  const unsubscribe = await post('unsubscribe', { token: await createConfirmToken(subscriber) })

  expect([confirm.status, unsubscribe.status]).toEqual([400, 400])
  expect([confirm.body, unsubscribe.body]).toEqual([INVALID_TOKEN, INVALID_TOKEN])
  expect((await findSubscriber()).status).toBe('pending')
})

test.each(['confirm', 'unsubscribe'])('%s refuses a wrong or missing token', async (path) => {
  const wrong = await post(path, { token: 'random text' })
  expect(wrong.status).toBe(400)
  expect(wrong.body).toEqual(INVALID_TOKEN)

  const missing = await post(path, {})
  expect(missing.status).toBe(400)
  expect(missing.body.error.code).toBe('VALIDATION_ERROR')
  expect(missing.body.error.fields).toEqual({ token: 'This link no longer works.' })
})

test.each(['confirm', 'unsubscribe'])('%s changes nothing on a GET request', async (path) => {
  const subscriber = await createSubscriber()
  const token = await (path === 'confirm' ? createConfirmToken : createUnsubscribeToken)(subscriber)

  const res = await request(app).get(`/api/newsletter/${path}`).query({ token }).set('x-internal-key', KEY)
  expect(res.status).toBe(404)
  expect(await findSubscriber()).toEqual(subscriber)
})

test.each(['confirm', 'unsubscribe'])('%s stops the 31st request in one hour', async (path) => {
  for (let count = 0; count < 30; count += 1) {
    expect((await post(path, { token: 'random text' })).status).toBe(400)
  }
  expect((await post(path, { token: 'random text' })).status).toBe(429)
})

test('refuses a call without the key', async () => {
  const res = await request(app).post('/api/newsletter/subscribe').send({ email: EMAIL })
  expect(res.status).toBe(401)
  expect(await Subscriber.countDocuments()).toBe(0)
})

test('creates the unique, delivery and expiry indexes', async () => {
  const indexes = await Subscriber.collection.indexes()
  expect(indexes).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: { email: 1 }, unique: true }),
    expect.objectContaining({ key: { requestId: 1 }, unique: true }),
    expect.objectContaining({ key: { 'delivery.status': 1, 'delivery.nextAttemptAt': 1 } }),
    expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
  ]))
})
