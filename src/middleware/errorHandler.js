import { AppError } from '../utils/AppError.js'
import { logger } from '../utils/logger.js'

function toAppError(error) {
  if (error instanceof AppError) return error
  if (error?.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request is too large.')
  }
  // Broken JSON or a broken address, reported by Express itself.
  if (error?.status >= 400 && error.status < 500) {
    return new AppError(400, 'VALIDATION_ERROR', 'The request could not be read.')
  }
  return new AppError(500, 'SERVER_ERROR', 'Something went wrong. Please try again.')
}

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', 'This address does not exist.'))
}

// Express knows an error handler by its four parameters, so next must stay.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error)

  const { status, code, message, fields } = toAppError(error)

  if (status >= 500) {
    // The stack helps us. The message can hold visitor data, so it is not logged.
    const stack = error?.stack?.split('\n').filter((line) => line.trim().startsWith('at '))
    logger.error({ name: error?.name, method: req.method, path: req.path, stack }, 'Request failed')
  }

  res.status(status).json({ success: false, error: { code, message, ...(fields && { fields }) } })
}
