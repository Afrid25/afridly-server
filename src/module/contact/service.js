import { buildContactEmail } from '../email/templates.js'
import { addEmailQueue, wakeWorker } from '../email/worker.js'
import { ContactMessage } from './model.js'

const DUPLICATE_KEY = 11000

addEmailQueue({
  Model: ContactMessage,
  buildEmail: (message) => ({ ...buildContactEmail(message), idempotencyKey: `contact/${message._id}` }),
})

// Returns true for a new message, false when this submissionId is already saved.
export async function saveContactMessage({ website, organization, ...fields }) {
  // A bot filled the hidden field. It gets the normal answer, so it learns nothing.
  if (website) return true

  try {
    await ContactMessage.create({ ...fields, organization: organization || null })
    wakeWorker()
    return true
  } catch (error) {
    // The unique index also stops two equal requests at the same moment.
    if (error?.code === DUPLICATE_KEY) return false
    throw error
  }
}
