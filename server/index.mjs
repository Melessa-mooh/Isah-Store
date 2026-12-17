import { createStore } from './store.mjs'

const app = createStore(process.env)
const server = app.listen(Number(process.env.PORT || 8080), '127.0.0.1', () => {
  console.log('Isah Store API listening on port', server.address().port)
})
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () =>
    server.close(async () => {
      await app.locals.close()
    }),
  )
}
