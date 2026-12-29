import { z } from 'zod'
import { emailField } from '../../utils/emailField.js'

export const TOPICS = ['project', 'product', 'other']

const NAME_ERROR = 'Enter your name.'
const ORGANIZATION_ERROR = 'Keep this under 120 characters.'
const MESSAGE_ERROR = 'Write at least 20 characters so we can help.'

// The same rules and texts are used by the form in afridly-client.
export const contactSchema = z.object({
  submissionId: z.uuid('Please reload the page and try again.'),
  name: z.string(NAME_ERROR).trim().min(2, NAME_ERROR).max(80, 'Keep this under 80 characters.'),
  email: emailField,
  organization: z.string(ORGANIZATION_ERROR).trim().max(120, ORGANIZATION_ERROR).optional(),
  topic: z.enum(TOPICS, 'Choose a topic.'),
  message: z.string(MESSAGE_ERROR).trim().min(20, MESSAGE_ERROR).max(3000, 'Keep this under 3000 characters.'),
  // Hidden trap. People never see it, so only bots fill it.
  website: z.string().optional(),
})
