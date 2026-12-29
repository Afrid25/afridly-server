import { AppError } from '../utils/AppError.js'

// One text per field: the first problem Zod found.
function toFields(issues) {
  return issues.reduce((fields, issue) => {
    const name = issue.path[0]
    if (name === undefined || name in fields) return fields
    return { ...fields, [name]: issue.message }
  }, {})
}

export function validate(schema) {
  return (req, res, next) => {
    // Without a body every required field is reported as missing.
    const result = schema.safeParse(req.body ?? {})
    if (!result.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Please check the form.', toFields(result.error.issues))
    }
    req.valid = { body: result.data }
    next()
  }
}
