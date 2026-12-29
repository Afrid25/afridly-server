import { logger } from '../../utils/logger.js'
import { sendEmail } from './sendEmail.js'

const SECOND_MS = 1000
const MINUTE_MS = 60 * SECOND_MS
const RUN_EVERY_MS = 60 * SECOND_MS
const LOCK_MS = 2 * MINUTE_MS
// The wait after the 1st, 2nd, 3rd, 4th and 5th failed try.
const RETRY_WAITS_MS = [1, 5, 30, 2 * 60, 12 * 60].map((minutes) => minutes * MINUTE_MS)
const MAX_ATTEMPTS = RETRY_WAITS_MS.length + 1

const queues = []
let timer = null
let currentRun = null
let shouldRunAgain = false

// A module adds its own records here. The worker does not know what they mean.
// filter: extra rule for records that may be sent. buildEmail: turns a record into an email.
export function addEmailQueue({ Model, filter = {}, buildEmail }) {
  queues.push({ Model, filter, buildEmail })
}

// One database step, so two workers can never take the same record.
function claimRecord({ Model, filter }) {
  const now = new Date()
  return Model.findOneAndUpdate(
    {
      ...filter,
      $or: [
        { 'delivery.status': 'pending', 'delivery.nextAttemptAt': { $lte: now } },
        // Its worker stopped before it finished.
        { 'delivery.status': 'sending', 'delivery.lockedUntil': { $lte: now } },
      ],
    },
    {
      $set: { 'delivery.status': 'sending', 'delivery.lockedUntil': new Date(now.getTime() + LOCK_MS) },
      $inc: { 'delivery.attempts': 1 },
    },
    { sort: { 'delivery.nextAttemptAt': 1 }, returnDocument: 'after' },
  ).lean()
}

// Changes the record only while this claim still owns it, not after a new request replaced it.
function finishClaim({ Model }, { _id, delivery }, changes) {
  const values = Object.entries({ ...changes, lockedUntil: null })
  return Model.updateOne(
    {
      _id,
      'delivery.status': 'sending',
      'delivery.attempts': delivery.attempts,
      'delivery.lockedUntil': delivery.lockedUntil,
    },
    { $set: Object.fromEntries(values.map(([name, value]) => [`delivery.${name}`, value])) },
  )
}

async function markFailedTry(queue, record, errorName) {
  const { attempts } = record.delivery
  const details = { id: String(record._id), attempts, name: errorName }

  if (attempts >= MAX_ATTEMPTS) {
    await finishClaim(queue, record, { status: 'failed', lastError: errorName })
    logger.error(details, 'Email failed for the last time')
    return
  }

  const nextAttemptAt = new Date(Date.now() + RETRY_WAITS_MS[attempts - 1])
  await finishClaim(queue, record, { status: 'pending', nextAttemptAt, lastError: errorName })
  logger.warn(details, 'Email failed and will be tried again')
}

async function deliver(queue, record) {
  // The server stopped during the last try, so there is no try left.
  if (record.delivery.attempts > MAX_ATTEMPTS) return markFailedTry(queue, record, 'Interrupted')

  try {
    await sendEmail(await queue.buildEmail(record))
  } catch (error) {
    // Only the name. An error message can contain an address.
    return markFailedTry(queue, record, error?.name ?? 'Error')
  }
  await finishClaim(queue, record, { status: 'sent', sentAt: new Date(), lastError: null })
}

// Sends everything that is due now, one by one.
export async function deliverDueEmails(shouldStop = () => false) {
  for (const queue of queues) {
    try {
      while (!shouldStop()) {
        const record = await claimRecord(queue)
        if (!record) break
        await deliver(queue, record)
      }
    } catch (error) {
      // A database problem. The records stay, and the next run takes them.
      logger.error({ name: error?.name }, 'Email run stopped')
    }
  }
}

async function runUntilDone() {
  do {
    shouldRunAgain = false
    await deliverDueEmails(() => !timer)
  } while (shouldRunAgain && timer)
  currentRun = null
}

// Call after a save. It never waits and never throws. It does nothing before startWorker.
export function wakeWorker() {
  if (!timer) return
  if (currentRun) {
    shouldRunAgain = true
    return
  }
  currentRun = runUntilDone()
}

export function startWorker() {
  if (timer) return
  timer = setInterval(wakeWorker, RUN_EVERY_MS)
  wakeWorker()
}

// Takes no new record, and waits for the email that is being sent now.
export async function stopWorker() {
  clearInterval(timer)
  timer = null
  await currentRun
}
