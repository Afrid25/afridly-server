import { ContactMessage } from './model.js'

const DUPLICATE_KEY = 11000

// Returns true for a new message, false when this submissionId is already saved.
export async function saveContactMessage({ website, organization, ...fields }) {
  // A bot filled the hidden field. It gets the normal answer, so it learns nothing.
  if (website) return true

  try {
    await ContactMessage.create({ ...fields, organization: organization || null })
    return true
  } catch (error) {
    // The unique index also stops two equal requests at the same moment.
    if (error?.code === DUPLICATE_KEY) return false
    throw error
  }
}
