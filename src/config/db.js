import mongoose from 'mongoose'
import { env } from './env.js'

const SERVER_SELECTION_TIMEOUT_MS = 5000

export function connectDB() {
  return mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
    autoIndex: env.NODE_ENV !== 'production',
  })
}

export function isDBConnected() {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected
}
