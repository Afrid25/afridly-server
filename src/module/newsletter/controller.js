import { sendSuccess } from '../../utils/sendSuccess.js'
import { confirmSubscription, subscribe, unsubscribe } from './service.js'

const ACCEPTED = 202

export async function createSubscription(req, res) {
  await subscribe(req.valid.body)
  sendSuccess(res, { received: true }, { status: ACCEPTED })
}

export async function createConfirmation(req, res) {
  await confirmSubscription(req.valid.body)
  sendSuccess(res, { status: 'active' })
}

export async function createUnsubscription(req, res) {
  await unsubscribe(req.valid.body)
  sendSuccess(res, { status: 'unsubscribed' })
}
