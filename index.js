import mongoose from 'mongoose'
import app from './src/app.js'
import { connectDB } from './src/config/db.js'
import { env } from './src/config/env.js'
import { startWorker, stopWorker } from './src/module/email/worker.js'
import { logger } from './src/utils/logger.js'

const SHUTDOWN_LIMIT_MS = 10_000

try {
  await connectDB()
} catch (error) {
  logger.error({ name: error.name }, 'Could not connect to MongoDB')
  process.exit(1)
}

const server = app.listen(env.PORT, (error) => {
  if (error) throw error
  logger.info(`Afridly API is running on port ${env.PORT}`)
  startWorker()
})

let isStopping = false

async function shutDown() {
  if (isStopping) return
  isStopping = true
  // An email that is cut off here is taken again after its lock ends.
  setTimeout(() => process.exit(1), SHUTDOWN_LIMIT_MS).unref()

  await new Promise((resolve) => server.close(resolve))
  await stopWorker()
  await mongoose.disconnect()
  process.exit(0)
}

process.on('SIGINT', shutDown)
process.on('SIGTERM', shutDown)
