import { isIP } from 'node:net'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import { AppError } from '../utils/AppError.js'

const ONE_HOUR_MS = 60 * 60 * 1000

// Safe to trust: checkInternalKey ran first, so only our website sends this header.
function getVisitorKey(req) {
  const ip = req.get('x-client-ip') ?? ''
  return isIP(ip) ? ipKeyGenerator(ip) : 'unknown'
}

// Each call counts on its own, so one route does not use up the limit of another.
export function limitRequests(max) {
  return rateLimit({
    windowMs: ONE_HOUR_MS,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: getVisitorKey,
    handler: (req, res, next) => {
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many requests. Please try again later.'))
    },
  })
}
