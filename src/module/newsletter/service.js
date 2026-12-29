import { randomUUID } from 'node:crypto'
import { env } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import { createToken, readToken } from '../../utils/tokens.js'
import { buildConfirmEmail } from '../email/templates.js'
import { addEmailQueue, wakeWorker } from '../email/worker.js'
import { Subscriber } from './model.js'

const DUPLICATE_KEY = 11000
const RESEND_WAIT_MS = 10 * 60 * 1000
const PENDING_KEPT_MS = 7 * 24 * 60 * 60 * 1000

async function createConfirmEmail({ _id, email, requestId }) {
  const confirmToken = await createToken('confirm', requestId, env.TOKEN_SECRET, '48h')
  const unsubscribeToken = await createToken('unsubscribe', String(_id), env.TOKEN_SECRET)

  return {
    ...buildConfirmEmail({
      to: email,
      confirmLink: `${env.SITE_URL}/newsletter/confirm?token=${confirmToken}`,
      unsubscribeLink: `${env.SITE_URL}/newsletter/unsubscribe?token=${unsubscribeToken}`,
    }),
    idempotencyKey: `confirm/${requestId}`,
  }
}

// Only while pending, so unsubscribing also cancels an email that is still waiting.
addEmailQueue({ Model: Subscriber, filter: { status: 'pending' }, buildEmail: createConfirmEmail })

// Returns nothing on purpose: the answer must not show who is on the list.
export async function subscribe({ email, website }) {
  // A bot filled the hidden field. It gets the normal answer, so it learns nothing.
  if (website) return

  const now = Date.now()
  const mayAskAgain = {
    email,
    status: { $in: ['pending', 'unsubscribed'] },
    lastRequestedAt: { $lte: new Date(now - RESEND_WAIT_MS) },
  }
  const newRequest = {
    status: 'pending',
    requestId: randomUUID(),
    lastRequestedAt: new Date(now),
    delivery: {},
    expiresAt: new Date(now + PENDING_KEPT_MS),
  }

  try {
    await Subscriber.updateOne(mayAskAgain, { $set: newRequest }, { upsert: true })
    wakeWorker()
  } catch (error) {
    // The address exists but may not ask now: it is active, or it asked less than 10 minutes ago.
    if (error?.code !== DUPLICATE_KEY) throw error
  }
}

const invalidToken = () => new AppError(400, 'INVALID_TOKEN', 'This link no longer works.')

export async function confirmSubscription({ token }) {
  const requestId = await readToken(token, 'confirm', env.TOKEN_SECRET)
  if (!requestId) throw invalidToken()

  const { matchedCount } = await Subscriber.updateOne(
    { requestId, status: 'pending' },
    // Without removing expiresAt, MongoDB would delete an active subscriber.
    { $set: { status: 'active', confirmedAt: new Date() }, $unset: { expiresAt: 1 } },
  )
  if (matchedCount > 0) return

  // Pressing the button again is fine. A stopped, replaced or deleted request is not.
  const isActive = await Subscriber.exists({ requestId, status: 'active' })
  if (!isActive) throw invalidToken()
}

export async function unsubscribe({ token }) {
  const id = await readToken(token, 'unsubscribe', env.TOKEN_SECRET)
  if (!id) throw invalidToken()

  // No match means already unsubscribed or deleted. For the visitor both are done.
  await Subscriber.updateOne(
    { _id: id, status: { $in: ['pending', 'active'] } },
    { $set: { status: 'unsubscribed', unsubscribedAt: new Date() }, $unset: { expiresAt: 1 } },
  )
}
