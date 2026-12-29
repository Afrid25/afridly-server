import { z } from 'zod'

const EMAIL_ERROR = 'Enter a valid email address, like name@example.com.'

// One rule for every form with an email field. The forms in afridly-client use the same rule and text.
export const emailField = z.string(EMAIL_ERROR).trim().toLowerCase().max(254, EMAIL_ERROR).pipe(z.email(EMAIL_ERROR))
