import { Router } from 'express'
import { limitRequests } from '../../middleware/limitRequests.js'
import { validate } from '../../middleware/validate.js'
import { createContactMessage } from './controller.js'
import { contactSchema } from './validation.js'

const MAX_PER_HOUR = 10

export const contactRouter = Router()

contactRouter.post('/', limitRequests(MAX_PER_HOUR), validate(contactSchema), createContactMessage)
