import { randomUUID } from 'node:crypto'
import { Subscriber } from './model.js'

const DUPLICATE_KEY = 11000
const RESEND_WAIT_MS = 10 * 60 * 1000
const PENDING_KEPT_MS = 7 * 24 * 60 * 60 * 1000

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
  } catch (error) {
    // The address exists but may not ask now: it is active, or it asked less than 10 minutes ago.
    if (error?.code !== DUPLICATE_KEY) throw error
  }
}
