import { sendSuccess } from '../../utils/sendSuccess.js'
import { saveContactMessage } from './service.js'

export async function createContactMessage(req, res) {
  const isNew = await saveContactMessage(req.valid.body)
  sendSuccess(res, { received: true }, { status: isNew ? 201 : 200 })
}
