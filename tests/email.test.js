import { afterEach, expect, test, vi } from 'vitest'
import { sendEmail } from '../src/module/email/sendEmail.js'
import { buildConfirmEmail, buildContactEmail } from '../src/module/email/templates.js'

const MESSAGE = {
  name: 'Test Person',
  email: 'person@example.com',
  organization: 'Test School',
  topic: 'project',
  message: 'First line.\nSecond line.',
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.resetModules()
})

test('the contact email goes to the owner with all fields and replies to the visitor', () => {
  const email = buildContactEmail(MESSAGE)
  expect(email).toMatchObject({
    to: 'owner@example.com',
    replyTo: 'person@example.com',
    subject: 'New contact message (project) from Test Person',
  })
  for (const value of Object.values(MESSAGE)) expect(email.text).toContain(value)
})

test('the contact email shows a dash without an organization', () => {
  expect(buildContactEmail({ ...MESSAGE, organization: null }).text).toContain('Organization: -')
})

test.each(['\r\n', '\n', '\r', '\u2028', '\u0085', '\u0000'])('removes line breaks from name and topic in the subject (%j)', (lineBreak) => {
  const { subject, text } = buildContactEmail({
    ...MESSAGE,
    name: `Test${lineBreak}Bcc: victim@example.com`,
    topic: `project${lineBreak}X-Bad: yes`,
  })
  expect(subject).toBe('New contact message (project X-Bad: yes) from Test Bcc: victim@example.com')
  expect(text).toContain('Name: Test Bcc: victim@example.com\n')
})

test('the confirm email has both links and says it can be ignored', () => {
  const email = buildConfirmEmail({ to: 'person@example.com', confirmLink: 'https://a.example/c', unsubscribeLink: 'https://a.example/u' })
  expect(email.to).toBe('person@example.com')
  expect(email.text).toContain('https://a.example/c\n')
  expect(email.text).toContain('https://a.example/u')
  expect(email.text).toContain('48 hours')
  expect(email.text).toContain('If you did not ask for this, ignore it.')
})

test('console mode prints the email', async () => {
  const print = vi.spyOn(console, 'log').mockImplementation(() => {})
  await sendEmail(buildContactEmail(MESSAGE))
  const printed = print.mock.calls.join('\n')
  expect(printed).toContain('To: owner@example.com')
  expect(printed).toContain('Reply-To: person@example.com')
  expect(printed).toContain('Second line.')
})

test('resend mode fails and prints nothing until real sending exists', async () => {
  vi.stubEnv('EMAIL_MODE', 'resend')
  vi.stubEnv('MAIL_FROM', 'Afridly <hello@example.com>')
  vi.stubEnv('RESEND_API_KEY', 'not-a-real-key')
  vi.resetModules()
  const print = vi.spyOn(console, 'log').mockImplementation(() => {})
  const fresh = await import('../src/module/email/sendEmail.js')

  await expect(fresh.sendEmail(buildContactEmail(MESSAGE))).rejects.toThrow('not ready')
  expect(print).not.toHaveBeenCalled()
})
