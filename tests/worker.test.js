import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import app from '../src/app.js'
import { ContactMessage } from '../src/module/contact/model.js'
import { sendEmail } from '../src/module/email/sendEmail.js'
import { deliverDueEmails, startWorker, stopWorker } from '../src/module/email/worker.js'
import { Subscriber } from '../src/module/newsletter/model.js'
import { logger } from '../src/utils/logger.js'
import { clearDatabase, startDatabase, stopDatabase } from './helpers/database.js'

vi.mock('../src/module/email/sendEmail.js', () => ({ sendEmail: vi.fn() }))

const KEY = 'test-key-test-key-test-key-test-key'
const START_TIMEOUT_MS = 60_000
const MINUTE_MS = 60 * 1000
const EMAIL = 'person@example.com'

let log

beforeAll(startDatabase, START_TIMEOUT_MS)
beforeEach(() => {
  sendEmail.mockReset().mockResolvedValue()
  log = {
    warn: vi.spyOn(logger, 'warn').mockImplementation(() => {}),
    error: vi.spyOn(logger, 'error').mockImplementation(() => {}),
  }
})
afterEach(async () => {
  await stopWorker()
  vi.useRealTimers()
  vi.restoreAllMocks()
  await clearDatabase()
})
afterAll(stopDatabase)

// nextAttemptAt is set here, because the default of the model does not follow the stopped clock.
const createMessage = (delivery = {}) => ContactMessage.create({
  submissionId: randomUUID(), name: 'Test Person', email: EMAIL, topic: 'project', message: 'A message for the test.',
  delivery: { nextAttemptAt: new Date(), ...delivery },
})
const createSubscriber = (changes) => Subscriber.create({
  email: EMAIL, status: 'pending', requestId: randomUUID(), lastRequestedAt: new Date(), ...changes,
})
const readDelivery = async ({ _id }) => (await ContactMessage.findById(_id).lean()).delivery
const post = (path, body) => request(app).post(`/api/${path}`).set('x-internal-key', KEY).send(body)

function stopClock() {
  vi.useFakeTimers({ toFake: ['Date'] })
  return (ms) => vi.setSystemTime(Date.now() + ms)
}

function failSending() {
  sendEmail.mockRejectedValue(new Error(`could not reach ${EMAIL}`))
}

test('sends a waiting message once and marks it as sent', async () => {
  const message = await createMessage()
  await deliverDueEmails()
  await deliverDueEmails()

  expect(sendEmail).toHaveBeenCalledTimes(1)
  expect(sendEmail.mock.calls[0][0]).toMatchObject({
    to: 'owner@example.com', replyTo: EMAIL, idempotencyKey: `contact/${message._id}`,
  })
  const delivery = await readDelivery(message)
  expect(delivery).toMatchObject({ status: 'sent', attempts: 1, lockedUntil: null, lastError: null })
  expect(delivery.sentAt).toBeInstanceOf(Date)
})

test('waits 1 min, 5 min, 30 min, 2 h and 12 h, then gives up after the 6th try', async () => {
  const passTime = stopClock()
  failSending()
  const message = await createMessage()
  await deliverDueEmails()

  let tries = 1
  for (const minutes of [1, 5, 30, 120, 720]) {
    expect(await readDelivery(message)).toMatchObject({ status: 'pending', attempts: tries, lockedUntil: null, lastError: 'Error' })
    passTime(minutes * MINUTE_MS - 1)
    await deliverDueEmails()
    expect(sendEmail).toHaveBeenCalledTimes(tries)

    passTime(1)
    await deliverDueEmails()
    tries += 1
    expect(sendEmail).toHaveBeenCalledTimes(tries)
  }

  expect(await readDelivery(message)).toMatchObject({ status: 'failed', attempts: 6, sentAt: null })
  passTime(30 * 24 * 60 * MINUTE_MS)
  await deliverDueEmails()
  expect(sendEmail).toHaveBeenCalledTimes(6)

  expect(log.error).toHaveBeenCalledTimes(1)
  expect(log.error.mock.calls[0][0]).toMatchObject({ id: String(message._id), attempts: 6 })
  expect(JSON.stringify([log.warn.mock.calls, log.error.mock.calls])).not.toContain(EMAIL)
})

test('sends on a later try after a failure', async () => {
  const passTime = stopClock()
  sendEmail.mockRejectedValueOnce(new Error('down'))
  const message = await createMessage()
  await deliverDueEmails()
  passTime(MINUTE_MS)
  await deliverDueEmails()
  expect(await readDelivery(message)).toMatchObject({ status: 'sent', attempts: 2, lastError: null })
})

test('one failing email does not stop the others', async () => {
  sendEmail.mockRejectedValueOnce(new Error('down'))
  await createMessage()
  await createMessage()
  await createSubscriber()
  await deliverDueEmails()
  expect(sendEmail).toHaveBeenCalledTimes(3)
  expect(await ContactMessage.countDocuments({ 'delivery.status': 'sent' })).toBe(1)
  expect(await Subscriber.countDocuments({ 'delivery.status': 'sent' })).toBe(1)
})

test('two workers at the same moment send one email', async () => {
  await createMessage()
  await Promise.all([deliverDueEmails(), deliverDueEmails()])
  expect(sendEmail).toHaveBeenCalledTimes(1)
})

test('takes a stuck record again only after its lock ends', async () => {
  const passTime = stopClock()
  const message = await createMessage({ status: 'sending', attempts: 1, lockedUntil: new Date(Date.now() + 2 * MINUTE_MS) })
  await deliverDueEmails()
  expect(sendEmail).not.toHaveBeenCalled()

  passTime(2 * MINUTE_MS)
  await deliverDueEmails()
  expect(sendEmail).toHaveBeenCalledTimes(1)
  expect(await readDelivery(message)).toMatchObject({ status: 'sent', attempts: 2 })
})

test('does not try a 7th time when the server stopped during the 6th', async () => {
  const message = await createMessage({ status: 'sending', attempts: 6, lockedUntil: new Date(Date.now() - 1) })
  await deliverDueEmails()
  expect(sendEmail).not.toHaveBeenCalled()
  expect(await readDelivery(message)).toMatchObject({ status: 'failed', lastError: 'Interrupted' })
})

test('sends confirm and unsubscribe links that really work', async () => {
  const subscriber = await createSubscriber()
  await deliverDueEmails()

  const email = sendEmail.mock.calls[0][0]
  expect(email).toMatchObject({ to: EMAIL, idempotencyKey: `confirm/${subscriber.requestId}` })
  const readLink = (path) => email.text.match(new RegExp(`http://localhost:3000/newsletter/${path}\\?token=(\\S+)`))[1]

  expect((await post('newsletter/confirm', { token: readLink('confirm') })).status).toBe(200)
  expect((await Subscriber.findOne().lean()).status).toBe('active')
  expect((await post('newsletter/unsubscribe', { token: readLink('unsubscribe') })).status).toBe(200)
  expect((await Subscriber.findOne().lean()).status).toBe('unsubscribed')
})

test.each(['active', 'unsubscribed'])('sends no confirm email to an %s address', async (status) => {
  await createSubscriber({ status })
  await deliverDueEmails()
  expect(sendEmail).not.toHaveBeenCalled()
})

test('a new request made while the old email is being sent still gets its own email', async () => {
  const subscriber = await createSubscriber()
  const requestId = randomUUID()
  sendEmail.mockImplementationOnce(() => Subscriber.updateOne({ _id: subscriber._id }, { $set: { requestId, delivery: {} } }))
  await deliverDueEmails()
  expect(sendEmail.mock.calls.map(([email]) => email.idempotencyKey)).toEqual([
    `confirm/${subscriber.requestId}`, `confirm/${requestId}`,
  ])
})

test('a saved message and a new subscriber wake the worker', async () => {
  startWorker()
  const body = { submissionId: randomUUID(), name: 'Test Person', email: EMAIL, topic: 'project', message: 'A message for the test.' }
  expect((await post('contact', body)).status).toBe(201)
  await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(1))
  expect((await post('newsletter/subscribe', { email: EMAIL })).status).toBe(202)
  await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(2))
})

test('the answer does not wait for the email, and stopping does', async () => {
  let finishSending
  sendEmail.mockImplementation(() => new Promise((resolve) => { finishSending = resolve }))
  startWorker()
  expect((await post('newsletter/subscribe', { email: EMAIL })).status).toBe(202)
  await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(1))

  const stopped = stopWorker()
  finishSending()
  await stopped
  expect((await Subscriber.findOne().lean()).delivery.status).toBe('sent')
})

test('looks for waiting emails again every 60 seconds', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  startWorker()
  await createMessage()
  vi.advanceTimersByTime(MINUTE_MS)
  await vi.waitFor(() => expect(sendEmail).toHaveBeenCalled())
})

test('a database problem is logged and does not throw', async () => {
  vi.spyOn(ContactMessage, 'findOneAndUpdate').mockImplementationOnce(() => { throw new Error('down') })
  await createSubscriber()
  await deliverDueEmails()
  expect(log.error).toHaveBeenCalledWith({ name: 'Error' }, 'Email run stopped')
  expect(sendEmail).toHaveBeenCalledTimes(1)
})
