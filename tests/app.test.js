import request from 'supertest'
import { expect, test } from 'vitest'
import app from '../src/app.js'

const KEY = 'test-key-test-key-test-key-test-key'

test('says so when the database is not connected', async () => {
  const res = await request(app).get('/api/health')
  expect(res.status).toBe(503)
  expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE')
})

test('refuses a request without the key', async () => {
  const res = await request(app).post('/api/anything')
  expect(res.status).toBe(401)
})

test('answers 404 for an unknown address', async () => {
  const res = await request(app).post('/api/anything').set('x-internal-key', KEY)
  expect(res.status).toBe(404)
  expect(res.body).toEqual({
    success: false,
    error: { code: 'NOT_FOUND', message: 'This address does not exist.' },
  })
})

test('answers 400 for broken JSON', async () => {
  const res = await request(app).post('/api/anything')
    .set('x-internal-key', KEY).set('content-type', 'application/json').send('{bad')
  expect(res.status).toBe(400)
})
