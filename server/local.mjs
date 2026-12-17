import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { createServer, loadEnv } from 'vite'
import { createStore } from './store.mjs'
import { once } from 'node:events'

const env = loadEnv('development', process.cwd(), '')
const temporary = process.argv.includes('--temporary') || !env.MONGODB_URI
const replica = temporary
  ? await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } })
  : undefined
const app = createStore(
  replica
    ? { ...env, MONGODB_URI: replica.getUri(), MONGODB_DB: 'isah_temporary' }
    : env,
)
const api = app.listen(0, '127.0.0.1')
await once(api, 'listening')
process.env.API_PROXY_TARGET = 'http://127.0.0.1:' + api.address().port
let vite
async function stop() {
  await vite?.close()
  api.close()
  await app.locals.close()
  await replica?.stop()
}
try {
  vite = await createServer({ server: { port: 5173, strictPort: true } })
  await vite.listen()
  if (temporary)
    console.log('Temporary MongoDB. All test data is discarded on shutdown.')
  vite.printUrls()
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop)
} catch (error) {
  await stop()
  throw error
}
