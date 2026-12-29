import mongoose from 'mongoose'
import { deliverySchema } from '../../utils/deliverySchema.js'

export const SUBSCRIBER_STATUSES = ['pending', 'active', 'unsubscribed']

const subscriberSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true },
    status: { type: String, enum: SUBSCRIBER_STATUSES, required: true },
    // New for each confirm email. The confirm link carries it, so an older link stops working.
    requestId: { type: String, required: true, unique: true },
    lastRequestedAt: { type: Date, required: true },
    delivery: { type: deliverySchema, default: () => ({}) },
    confirmedAt: { type: Date, default: null },
    unsubscribedAt: { type: Date, default: null },
    // Only while pending. It must be removed later, or MongoDB deletes the record.
    expiresAt: { type: Date },
    createdAt: { type: Date, default: Date.now, immutable: true },
  },
  { collection: 'subscribers' },
)

subscriberSchema.index({ 'delivery.status': 1, 'delivery.nextAttemptAt': 1 })
// MongoDB deletes an unconfirmed address once its expiresAt date has passed.
subscriberSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const Subscriber = mongoose.model('Subscriber', subscriberSchema)
