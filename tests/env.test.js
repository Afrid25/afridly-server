import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
})

function loadEnv(changes) {
  for (const [name, value] of Object.entries(changes)) vi.stubEnv(name, value)
  vi.resetModules()
  return import('../src/config/env.js')
}

const RESEND = { EMAIL_MODE: 'resend', MAIL_FROM: 'Afridly <hello@example.com>', RESEND_API_KEY: 'not-a-real-key' }

test('console mode does not need a sender or a Resend key', async () => {
  const { env } = await loadEnv({ MAIL_FROM: '', RESEND_API_KEY: '' })
  expect(env.EMAIL_MODE).toBe('console')
  expect(env.MAIL_FROM).toBeUndefined()
})

test('resend mode starts in production when everything is set', async () => {
  const { env } = await loadEnv({ ...RESEND, NODE_ENV: 'production' })
  expect(env.EMAIL_MODE).toBe('resend')
})

test.each(['MAIL_FROM', 'RESEND_API_KEY'])('resend mode needs %s', async (name) => {
  await expect(loadEnv({ ...RESEND, [name]: '' })).rejects.toThrow(`Missing or wrong env values: ${name}`)
})

test('production refuses console mode', async () => {
  await expect(loadEnv({ NODE_ENV: 'production' })).rejects.toThrow('Missing or wrong env values: EMAIL_MODE')
})

test('names a wrong value but never shows it', async () => {
  const error = await loadEnv({ CONTACT_TO: 'private-text', EMAIL_MODE: 'other' }).catch((reason) => reason)
  expect(error.message).toBe('Missing or wrong env values: EMAIL_MODE, CONTACT_TO')
})
