import { afterEach, expect, test, vi } from 'vitest'
import { createToken, readToken } from '../src/utils/tokens.js'

const SECRET = 'test-secret-test-secret-test-secret'
const ID = '3f0c9a52-7a55-4b0e-9c1d-2f6a8f0b1c2d'
const HOUR_MS = 60 * 60 * 1000

afterEach(() => {
  vi.useRealTimers()
})

test('gives back the id of a good token', async () => {
  const token = await createToken('confirm', ID, SECRET, '48h')
  expect(await readToken(token, 'confirm', SECRET)).toBe(ID)
})

test('refuses a token made for another purpose', async () => {
  const confirm = await createToken('confirm', ID, SECRET, '48h')
  const unsubscribe = await createToken('unsubscribe', ID, SECRET)
  expect(await readToken(confirm, 'unsubscribe', SECRET)).toBeNull()
  expect(await readToken(unsubscribe, 'confirm', SECRET)).toBeNull()
})

test('refuses a token signed with another secret', async () => {
  const token = await createToken('confirm', ID, 'other-secret-other-secret-other-secret')
  expect(await readToken(token, 'confirm', SECRET)).toBeNull()
})

test('refuses a token whose id was changed', async () => {
  const [header, , signature] = (await createToken('confirm', ID, SECRET)).split('.')
  const payload = Buffer.from(JSON.stringify({ iss: 'afridly', aud: 'confirm', sub: 'other' })).toString('base64url')
  expect(await readToken(`${header}.${payload}.${signature}`, 'confirm', SECRET)).toBeNull()
})

test.each(['', 'random text', 'a.b.c'])('refuses text that is not a token (%o)', async (text) => {
  expect(await readToken(text, 'confirm', SECRET)).toBeNull()
})

test('ends a 48 hour token on time, and never ends one without a limit', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const start = Date.now()
  const confirm = await createToken('confirm', ID, SECRET, '48h')
  const unsubscribe = await createToken('unsubscribe', ID, SECRET)

  vi.setSystemTime(start + 47 * HOUR_MS)
  expect(await readToken(confirm, 'confirm', SECRET)).toBe(ID)

  vi.setSystemTime(start + 49 * HOUR_MS)
  expect(await readToken(confirm, 'confirm', SECRET)).toBeNull()

  vi.setSystemTime(start + 10 * 365 * 24 * HOUR_MS)
  expect(await readToken(unsubscribe, 'unsubscribe', SECRET)).toBe(ID)
})
