import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import app from '../src/app.js'
import { Subscriber } from '../src/module/newsletter/model.js'
import { logger } from '../src/utils/logger.js'
import { clearDatabase, startDatabase, stopDatabase } from './helpers/database.js'

const KEY = 'test-key-test-key-test-key-test-key'
const START_TIMEOUT_MS = 60_000
const MINUTE_MS = 60 * 1000
const DAY_MS = 24 * 60 * MINUTE_MS
const EMAIL = 'person@example.com'
const RECEIVED = { success: true, data: { received: true } }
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
