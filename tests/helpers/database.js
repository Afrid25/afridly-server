import { MongoMemoryServer } from 'mongodb-memory-server'
import mongoose from 'mongoose'

let server

// A real MongoDB in memory. It never uses MONGODB_URI, so Atlas is not touched.
export async function startDatabase() {
  server = await MongoMemoryServer.create()
  await mongoose.connect(server.getUri('afridly_test'))
  // Wait for the indexes, because "saved once" depends on the unique one.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
}

export async function clearDatabase() {
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})))
}

export async function stopDatabase() {
  await mongoose.disconnect()
  await server?.stop()
}
