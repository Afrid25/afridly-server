import mongoose from 'mongoose'
import { deliverySchema } from '../../utils/deliverySchema.js'
import { TOPICS } from './validation.js'

const MONTHS_KEPT = 24

function getExpiryDate(createdAt) {
  const date = new Date(createdAt)
  date.setUTCMonth(date.getUTCMonth() + MONTHS_KEPT)
  return date
}

const contactMessageSchema = new mongoose.Schema(
  {
    submissionId: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    organization: { type: String, default: null },
    topic: { type: String, enum: TOPICS, required: true },
    message: { type: String, required: true },
    delivery: { type: deliverySchema, default: () => ({}) },
    createdAt: { type: Date, default: Date.now, immutable: true },
    expiresAt: {
      type: Date,
      default() {
        return getExpiryDate(this.createdAt)
      },
    },
  },
  { collection: 'contact_messages' },
)

contactMessageSchema.index({ 'delivery.status': 1, 'delivery.nextAttemptAt': 1 })
// MongoDB deletes a message once its expiresAt date has passed.
contactMessageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const ContactMessage = mongoose.model('ContactMessage', contactMessageSchema)
