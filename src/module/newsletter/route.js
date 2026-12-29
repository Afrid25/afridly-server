import { Router } from 'express'
import { limitRequests } from '../../middleware/limitRequests.js'
import { validate } from '../../middleware/validate.js'
import { createConfirmation, createSubscription, createUnsubscription } from './controller.js'
import { subscribeSchema, tokenSchema } from './validation.js'

const MAX_SUBSCRIBE_PER_HOUR = 10
const MAX_LINK_PER_HOUR = 30

export const newsletterRouter = Router()

newsletterRouter.post('/subscribe', limitRequests(MAX_SUBSCRIBE_PER_HOUR), validate(subscribeSchema), createSubscription)
// POST only. Email scanners open links by themselves, so a GET must never change anything.
newsletterRouter.post('/confirm', limitRequests(MAX_LINK_PER_HOUR), validate(tokenSchema), createConfirmation)
newsletterRouter.post('/unsubscribe', limitRequests(MAX_LINK_PER_HOUR), validate(tokenSchema), createUnsubscription)
