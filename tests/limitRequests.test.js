import express from 'express'
import request from 'supertest'
import { expect, test } from 'vitest'
import { errorHandler } from '../src/middleware/errorHandler.js'
import { limitRequests } from '../src/middleware/limitRequests.js'

const ONE_HOUR_SECONDS = 60 * 60

function createApp(max) {
  const app = express()
  app.post('/first', limitRequests(max), (req, res) => res.sendStatus(200))
  app.post('/second', limitRequests(max), (req, res) => res.sendStatus(200))
  app.use(errorHandler)
  return app
}

async function send(app, ip, path = '/first') {
  const call = request(app).post(path)
  return ip ? call.set('x-client-ip', ip) : call
}

test('stops a visitor after the limit and says when to retry', async () => {
  const app = createApp(2)
  expect((await send(app, '203.0.113.1')).status).toBe(200)
  expect((await send(app, '203.0.113.1')).status).toBe(200)

  const res = await send(app, '203.0.113.1')
  expect(res.status).toBe(429)
  expect(res.body.error.code).toBe('TOO_MANY_REQUESTS')
  expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
  expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(ONE_HOUR_SECONDS)
})

test('counts each visitor and each route separately', async () => {
  const app = createApp(1)
  await send(app, '203.0.113.1')
  expect((await send(app, '203.0.113.2')).status).toBe(200)
  expect((await send(app, '203.0.113.1', '/second')).status).toBe(200)
})

test('counts IPv4 visitors separately when written as IPv6', async () => {
  const app = createApp(1)
  await send(app, '::ffff:203.0.113.1')
  expect((await send(app, '::ffff:203.0.113.2')).status).toBe(200)
})

test('treats addresses from one IPv6 network as one visitor', async () => {
  const app = createApp(1)
  await send(app, '2001:db8:1:1::1')
  expect((await send(app, '2001:db8:1:1::2')).status).toBe(429)
})

test('uses one shared key when the address is missing or wrong', async () => {
  const app = createApp(1)
  await send(app)
  expect((await send(app, 'not-an-ip')).status).toBe(429)
})
