import { z } from 'zod'
import { emailField } from '../../utils/emailField.js'

export const subscribeSchema = z.object({
  email: emailField,
  // Hidden trap. People never see it, so only bots fill it.
  website: z.string().optional(),
})
