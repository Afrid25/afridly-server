import { Router } from 'express'
import { limitRequests } from '../../middleware/limitRequests.js'
import { validate } from '../../middleware/validate.js'
import { createSubscription } from './controller.js'
import { subscribeSchema } from './validation.js'

const MAX_SUBSCRIBE_PER_HOUR = 10

export const newsletterRouter = Router()

newsletterRouter.post('/subscribe', limitRequests(MAX_SUBSCRIBE_PER_HOUR), validate(subscribeSchema), createSubscription)
