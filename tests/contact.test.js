import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import app from '../src/app.js'
import { ContactMessage } from '../src/module/contact/model.js'
import { logger } from '../src/utils/logger.js'
import { clearDatabase, startDatabase, stopDatabase } from './helpers/database.js'

const KEY = 'test-key-test-key-test-key-test-key'
const START_TIMEOUT_MS = 60_000

let visitor = 0

beforeAll(startDatabase, START_TIMEOUT_MS)
// A new address for every test, so the limit of one test does not stop another.
beforeEach(() => {
  visitor += 1
})
afterEach(async () => {
  vi.restoreAllMocks()
  await clearDatabase()
})
afterAll(stopDatabase)

const createBody = (changes) => ({
  submissionId: randomUUID(),
  name: 'Test Person',
  email: 'person@example.com',
  organization: 'Test School',
  topic: 'project',
  message: 'This is a test message with enough text.',
  ...changes,
})

const send = (body) => request(app).post('/api/contact')
  .set('x-internal-key', KEY).set('x-client-ip', `203.0.113.${visitor}`).send(body)

test('saves a good message once, waiting for its email', async () => {
  const body = createBody()
  const res = await send(body)

  expect(res.status).toBe(201)
  expect(res.body).toEqual({ success: true, data: { received: true } })

  const saved = await ContactMessage.find().lean()
  expect(saved).toHaveLength(1)
  expect(saved[0]).toMatchObject({ ...body, delivery: { status: 'pending', attempts: 0 } })
  expect(JSON.stringify(saved[0])).not.toContain('203.0.113')
})

test('saves an empty organization as null', async () => {
  await send(createBody({ organization: '' }))
  expect((await ContactMessage.findOne().lean()).organization).toBeNull()
})

test('refuses wrong fields with their own texts and saves nothing', async () => {
  const res = await send(createBody({ email: 'wrong', topic: 'sales' }))

  expect(res.status).toBe(400)
  expect(res.body.error.code).toBe('VALIDATION_ERROR')
  expect(res.body.error.fields).toEqual({
    email: 'Enter a valid email address, like name@example.com.',
    topic: 'Choose a topic.',
  })
  expect(await ContactMessage.countDocuments()).toBe(0)
})

test('answers 200 for a repeated submissionId and keeps the first message', async () => {
  const body = createBody()
  await send(body)
  const res = await send({ ...body, name: 'Someone Else' })

  expect(res.status).toBe(200)
  expect(res.body).toEqual({ success: true, data: { received: true } })
  expect(await ContactMessage.countDocuments()).toBe(1)
  expect((await ContactMessage.findOne().lean()).name).toBe('Test Person')
})

test('saves one record when equal requests arrive at the same moment', async () => {
  const body = createBody()
  const answers = await Promise.all(Array.from({ length: 5 }, () => send(body)))

  expect(answers.map((res) => res.status).sort()).toEqual([200, 200, 200, 200, 201])
  expect(await ContactMessage.countDocuments()).toBe(1)
})

test('answers a bot normally but saves nothing', async () => {
  const res = await send(createBody({ website: 'https://spam.example' }))

  expect(res.status).toBe(201)
  expect(res.body).toEqual({ success: true, data: { received: true } })
  expect(await ContactMessage.countDocuments()).toBe(0)
})

test('stops the 11th request in one hour', async () => {
  for (let count = 0; count < 10; count += 1) {
    expect((await send(createBody())).status).toBe(201)
  }

  const res = await send(createBody())
  expect(res.status).toBe(429)
  expect(res.body.error.code).toBe('TOO_MANY_REQUESTS')
  expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
  expect(await ContactMessage.countDocuments()).toBe(10)
})

test('refuses a message without the key', async () => {
  const res = await request(app).post('/api/contact').send(createBody())
  expect(res.status).toBe(401)
  expect(await ContactMessage.countDocuments()).toBe(0)
})

test('does not claim success or show details when saving fails', async () => {
  const log = vi.spyOn(logger, 'error').mockImplementation(() => {})
  vi.spyOn(ContactMessage, 'create').mockRejectedValueOnce(new Error('secret person@example.com'))

  const res = await send(createBody())
  expect(res.status).toBe(500)
  expect(res.body.error).toEqual({ code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.' })
  expect(log).toHaveBeenCalledOnce()
  expect(JSON.stringify(log.mock.calls)).not.toContain('person@example.com')
})

test('creates the unique, delivery and expiry indexes', async () => {
  const indexes = await ContactMessage.collection.indexes()
  expect(indexes).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: { submissionId: 1 }, unique: true }),
    expect.objectContaining({ key: { 'delivery.status': 1, 'delivery.nextAttemptAt': 1 } }),
    expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
  ]))
})
