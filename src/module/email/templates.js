import { env } from '../../config/env.js'

// A line break in a subject could add a false email header.
const toOneLine = (text) => text.replace(/[\s\p{Cc}]+/gu, ' ').trim()

export function buildContactEmail({ name, email, organization, topic, message }) {
  const safeName = toOneLine(name)

  return {
    to: env.CONTACT_TO,
    replyTo: email,
    subject: `New contact message (${toOneLine(topic)}) from ${safeName}`,
    text: [
      `Name: ${safeName}`,
      `Email: ${email}`,
      `Organization: ${organization ? toOneLine(organization) : '-'}`,
      `Topic: ${toOneLine(topic)}`,
      '',
      message,
    ].join('\n'),
  }
}

export function buildConfirmEmail({ to, confirmLink, unsubscribeLink }) {
  return {
    to,
    subject: 'Confirm your Afridly subscription',
    text: [
      'Please confirm that you want emails from Afridly.',
      '',
      'Open this link and press the button. It works for 48 hours:',
      confirmLink,
      '',
      'If you did not ask for this, ignore it.',
      '',
      'To leave the list at any time:',
      unsubscribeLink,
    ].join('\n'),
  }
}
