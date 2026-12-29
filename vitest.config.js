import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
      SITE_URL: 'http://localhost:3000',
      INTERNAL_API_KEY: 'test-key-test-key-test-key-test-key',
      TOKEN_SECRET: 'test-secret-test-secret-test-secret',
    },
  },
})
