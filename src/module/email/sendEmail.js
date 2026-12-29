import { env } from '../../config/env.js'

function printEmail({ to, replyTo, subject, text }) {
  const lines = ['', '----- EMAIL (console mode, not sent) -----', `To: ${to}`]
  if (replyTo) lines.push(`Reply-To: ${replyTo}`)
  lines.push(`Subject: ${subject}`, '', text, '----- END -----', '')
  console.log(lines.join('\n'))
}

// Throws when the email was not sent, so the worker can try again.
export async function sendEmail(email) {
  if (env.EMAIL_MODE === 'console') return printEmail(email)
  // Real sending is added in S05. Until then nothing may look like it was sent.
  throw new Error('Real email is not ready yet')
}
