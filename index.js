import app from './src/app.js'
import { connectDB } from './src/config/db.js'
import { env } from './src/config/env.js'
import { logger } from './src/utils/logger.js'

try {
  await connectDB()
} catch (error) {
  logger.error({ name: error.name }, 'Could not connect to MongoDB')
  process.exit(1)
}

app.listen(env.PORT, (error) => {
  if (error) throw error
  logger.info(`Afridly API is running on port ${env.PORT}`)
})
