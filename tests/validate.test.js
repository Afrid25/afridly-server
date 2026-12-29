import express from 'express'
import request from 'supertest'
import { expect, test } from 'vitest'
import { z } from 'zod'
import { errorHandler } from '../src/middleware/errorHandler.js'
import { validate } from '../src/middleware/validate.js'

const schema = z.object({
  name: z.string('Enter your name.').trim().min(2, 'Too short.').regex(/^[a-z ]+$/i, 'Letters only.'),
  topic: z.string('Choose a topic.'),
})

const app = express()
app.use(express.json())
app.post('/', validate(schema), (req, res) => res.json(req.valid.body))
app.use(errorHandler)

test('passes on clean values and drops unknown fields', async () => {
  const res = await request(app).post('/').send({ name: '  Rahim ', topic: 'other', role: 'admin' })
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ name: 'Rahim', topic: 'other' })
})

test('gives each wrong field its first error text', async () => {
  const res = await request(app).post('/').send({ name: '1' })
  expect(res.status).toBe(400)
  expect(res.body.error).toEqual({
    code: 'VALIDATION_ERROR',
    message: 'Please check the form.',
    fields: { name: 'Too short.', topic: 'Choose a topic.' },
  })
})

test('reports every required field when there is no body', async () => {
  const res = await request(app).post('/')
  expect(res.status).toBe(400)
  expect(res.body.error.fields).toEqual({ name: 'Enter your name.', topic: 'Choose a topic.' })
})
