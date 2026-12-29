import 'dotenv/config'
import { z } from 'zod'

// An empty line in .env counts as missing.
const optionalText = z.string().trim().optional().transform((value) => value || undefined)

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  SITE_URL: z.url().transform((value) => new URL(value).origin),
  INTERNAL_API_KEY: z.string().min(32),
  TOKEN_SECRET: z.string().min(32),
  EMAIL_MODE: z.enum(['console', 'resend']),
  CONTACT_TO: z.email(),
  MAIL_FROM: optionalText,
  RESEND_API_KEY: optionalText,
}).superRefine((values, context) => {
  const refuse = (name) => context.addIssue({ code: 'custom', path: [name], message: 'Missing or wrong' })

  // Console mode prints private links and messages, so it is for development only.
  if (values.EMAIL_MODE === 'console' && values.NODE_ENV === 'production') refuse('EMAIL_MODE')
  if (values.EMAIL_MODE === 'resend' && !values.MAIL_FROM) refuse('MAIL_FROM')
  if (values.EMAIL_MODE === 'resend' && !values.RESEND_API_KEY) refuse('RESEND_API_KEY')
})

const result = schema.safeParse(process.env)

if (!result.success) {
  // Names only. A value must never reach a log.
  const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))]
  throw new Error(`Missing or wrong env values: ${names.join(', ')}`)
}

export const env = Object.freeze(result.data)
