import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { isDBConnected } from './config/db.js'
import { env } from './config/env.js'
import { checkInternalKey } from './middleware/checkInternalKey.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { contactRouter } from './module/contact/route.js'
import { newsletterRouter } from './module/newsletter/route.js'
import { AppError } from './utils/AppError.js'
import { sendSuccess } from './utils/sendSuccess.js'

const app = express()

app.use(helmet())
app.use(cors({ origin: [env.SITE_URL] }))

app.get('/api/health', (req, res) => {
  if (!isDBConnected()) {
    throw new AppError(503, 'SERVICE_UNAVAILABLE', 'The database is not connected.')
  }
  sendSuccess(res, { status: 'ok' })
})

app.use('/api', checkInternalKey)
app.use(express.json({ limit: '20kb' }))

// Modules are added here, one line each.
app.use('/api/contact', contactRouter)
app.use('/api/newsletter', newsletterRouter)

app.use(notFoundHandler)
app.use(errorHandler)

export default app
