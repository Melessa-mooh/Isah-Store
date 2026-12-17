import express from 'express'
import { fileURLToPath } from 'node:url'
import { createStore } from './store.mjs'

const app = createStore(process.env)
if (process.env.NODE_ENV === 'production') {
  const root = fileURLToPath(new URL('../dist/', import.meta.url))
  app.use(express.static(root, { index: false }))
  app.get('/{*path}', (req, res) => {
    if (req.path.startsWith('/api/') || !req.accepts('html'))
      return res.sendStatus(404)
    res.set('Cache-Control', 'no-cache').sendFile('index.html', { root })
  })
}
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
