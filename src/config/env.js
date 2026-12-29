import 'dotenv/config'
import { z } from 'zod'

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  SITE_URL: z.url().transform((value) => new URL(value).origin),
  INTERNAL_API_KEY: z.string().min(32),
  TOKEN_SECRET: z.string().min(32),
})

const result = schema.safeParse(process.env)

if (!result.success) {
  // Names only. A value must never reach a log.
  const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))]
  throw new Error(`Missing or wrong env values: ${names.join(', ')}`)
}

export const env = Object.freeze(result.data)
