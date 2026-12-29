import { expect, test } from 'vitest'
import { ContactMessage } from '../src/module/contact/model.js'
import { contactSchema } from '../src/module/contact/validation.js'

const good = {
  submissionId: '3f0c9a52-7a55-4b0e-9c1d-2f6a8f0b1c2d',
  name: 'Test Person',
  email: 'person@example.com',
  topic: 'project',
  message: 'This is a test message with enough text.',
}

const NAME = 'Enter your name.'
const EMAIL = 'Enter a valid email address, like name@example.com.'
const MESSAGE = 'Write at least 20 characters so we can help.'

test('cleans the values', () => {
  const result = contactSchema.parse({ ...good, name: '  Test Person ', email: ' Person@Example.COM ' })
  expect(result).toEqual(good)
})

test('accepts values exactly at the limits', () => {
  const atLimit = { ...good, name: 'a'.repeat(80), organization: 'a'.repeat(120), message: 'a'.repeat(3000) }
  expect(contactSchema.safeParse(atLimit).success).toBe(true)
  expect(contactSchema.safeParse({ ...good, name: 'ab', message: 'a'.repeat(20) }).success).toBe(true)
})

test.each([
  ['submissionId', undefined, 'Please reload the page and try again.'],
  ['submissionId', 'abc', 'Please reload the page and try again.'],
  ['name', undefined, NAME],
  ['name', ' a ', NAME],
  ['name', { $ne: null }, NAME],
  ['name', 'a'.repeat(81), 'Keep this under 80 characters.'],
  ['email', undefined, EMAIL],
  ['email', 'person@', EMAIL],
  ['email', `${'a'.repeat(250)}@example.com`, EMAIL],
  ['organization', 'a'.repeat(121), 'Keep this under 120 characters.'],
  ['topic', undefined, 'Choose a topic.'],
  ['topic', 'sales', 'Choose a topic.'],
  ['message', undefined, MESSAGE],
  ['message', `${'a'.repeat(19)}   `, MESSAGE],
  ['message', 'a'.repeat(3001), 'Keep this under 3000 characters.'],
])('refuses a wrong %s (%o)', (field, value, text) => {
  const result = contactSchema.safeParse({ ...good, [field]: value })
  expect(result.success).toBe(false)
  expect(result.error.issues[0].path).toEqual([field])
  expect(result.error.issues[0].message).toBe(text)
})

test('fills in the delivery and date fields of a new message', () => {
  const createdAt = new Date('2026-01-15T10:00:00.000Z')
  const message = new ContactMessage({ ...good, createdAt })

  expect(message.validateSync()).toBeUndefined()
  expect(message.organization).toBeNull()
  expect(message.delivery).toMatchObject({ status: 'pending', attempts: 0, lockedUntil: null, lastError: null, sentAt: null })
  expect(message.delivery.nextAttemptAt).toBeInstanceOf(Date)
  expect(message.expiresAt).toEqual(new Date('2028-01-15T10:00:00.000Z'))
})
