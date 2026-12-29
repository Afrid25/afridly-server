import { sendSuccess } from '../../utils/sendSuccess.js'
import { subscribe } from './service.js'

const ACCEPTED = 202

export async function createSubscription(req, res) {
  await subscribe(req.valid.body)
  sendSuccess(res, { received: true }, { status: ACCEPTED })
}
