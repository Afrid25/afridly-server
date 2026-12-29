import { createHash, timingSafeEqual } from 'node:crypto'
import { env } from '../config/env.js'
import { AppError } from '../utils/AppError.js'

// Hashing gives both values the same length, which timingSafeEqual needs.
const hash = (value) => createHash('sha256').update(value).digest()
const expected = hash(env.INTERNAL_API_KEY)

export function checkInternalKey(req, res, next) {
  const given = hash(req.get('x-internal-key') ?? '')
  if (!timingSafeEqual(given, expected)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Not allowed.')
  }
  next()
}
