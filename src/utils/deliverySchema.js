import mongoose from 'mongoose'

export const DELIVERY_STATUSES = ['pending', 'sending', 'sent', 'failed']

// Sits inside a record, so saving it and queueing its email is one write.
export const deliverySchema = new mongoose.Schema(
  {
    status: { type: String, enum: DELIVERY_STATUSES, default: 'pending', required: true },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    lockedUntil: { type: Date, default: null },
    lastError: { type: String, default: null },
    sentAt: { type: Date, default: null },
  },
  { _id: false },
)
