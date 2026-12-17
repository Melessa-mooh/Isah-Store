import { startSession } from './google-auth.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { MongoClient } from 'mongodb'
import { createStore, registerAccount } from './store.mjs'
import sharp from 'sharp'

test('Store API against isolated MongoDB', async (t) => {
  const rs = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const client = await MongoClient.connect(rs.getUri())
  const db = client.db('isah_store')
  await db.collection('users').insertMany([
    { _id: 'owner', legalName: 'owner', role: 'OWNER' },
    { _id: 'bob', legalName: 'bob' },
  ])
  const cookies = new Map(['owner', 'alice', 'bob'].map(id => [id, 'isah_session=' + startSession(id)]))
  const app = createStore({ MONGODB_URI: rs.getUri() })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await app.locals.close()
    await client.close()
    await rs.stop()
  })
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1'
  async function call(path, user, body, key, method) {
    const headers = { origin: 'http://127.0.0.1:5173' }
    if (user) headers.cookie = cookies.get(user)
    if (key) headers['Idempotency-Key'] = key
    const multipart = body instanceof FormData
    if (!multipart) headers['Content-Type'] = 'application/json'
    const response = await fetch(base + path, {
      headers,
      method: method ?? (body ? 'POST' : 'GET'),
      body: multipart ? body : JSON.stringify(body),
    })
    return {
      status: response.status,
      data: response.headers.get('content-type')?.includes('json')
        ? await response.json()
        : null,
    }
  }
  assert.equal(await registerAccount(db, { id: 'alice', legalName: 'alice', role: 'OWNER' }), 'CUSTOMER')
  assert.equal((await call('/me', 'bob')).data.role, 'CUSTOMER')
  assert.equal(await registerAccount(db, { id: 'owner', legalName: 'owner' }), 'OWNER')
  cookies.set('logout', 'isah_session=' + startSession('alice'))
  assert.equal((await call('/me', 'logout')).status, 200)
  assert.equal((await call('/auth/logout', 'logout', {})).status, 204)
  assert.equal((await call('/me', 'logout')).status, 401)
  assert.equal((await call('/owner/dashboard')).status, 401)
  assert.equal((await call('/owner/dashboard', 'alice')).status, 403)
  assert.equal((await call('/products')).data.content.length, 0)
  for (const path of ['inventory', 'customers', 'orders', 'payments', 'notifications', 'credit/applications'])
    assert.equal((await call('/owner/' + path, 'alice')).status, 403)
  for (const path of ['products', 'categories', 'inventory/adjustments', 'inventory/restock-plan'])
    assert.equal((await call('/owner/' + path, 'alice', { role: 'OWNER' })).status, 403)
  assert.equal((await call('/me', 'alice', { role: 'OWNER' }, null, 'PATCH')).status, 404)
  assert.equal((await call('/me', 'alice')).data.role, 'CUSTOMER')
  assert.equal((await call('/me/orders', 'owner')).status, 200)
  await db.collection('users').updateOne({ _id: 'owner' }, { $set: { role: 'CUSTOMER' } })
  assert.equal((await call('/owner/dashboard', 'owner')).status, 403)
  await db.collection('users').updateOne({ _id: 'owner' }, { $set: { role: 'OWNER' } })
  const created = await call('/owner/products', 'owner', {
    categoryId: 'rice',
    name: 'Test rice',
    variants: [
      {
        label: 'Small',
        unit: 'kg',
        price: '12.35',
        stockQty: 1,
        criticalThreshold: 1,
        lowThreshold: 3,
        targetStock: 8,
      },
    ],
  })
  assert.equal(created.status, 201)
  const variantId = created.data.variants[0].id
  assert.equal(
    (await call('/owner/inventory/restock-plan', 'owner', {})).data.items[0]
      .suggestedQuantity,
    7,
  )
  const cart = { mode: 'CASH', items: [{ variantId, quantity: 1 }] }
  const quote = async (user, mode = 'CASH') =>
    (await call('/orders/quote', user, { ...cart, mode })).data.quoteId
  const users = ['alice', 'bob']
  const requests = await Promise.all(
    users.map(async (user) => ({ quoteId: await quote(user), mode: 'CASH' })),
  )
  const results = await Promise.all(
    users.map((user, i) => call('/orders', user, requests[i], 'purchase')),
  )
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])
  const winner = results.findIndex((r) => r.status === 201)
  const order = results[winner].data
  assert.equal(
    (await call('/orders', users[winner], requests[winner], 'purchase')).data
      .id,
    order.id,
  )
  assert.equal(
    (await call('/me/orders/' + order.id, users[1 - winner])).status,
    404,
  )
  assert.equal(await db.collection('orders').countDocuments(), 1)
  assert.equal((await call('/owner/inventory', 'owner')).data[0].quantity, 0)
  await call('/owner/inventory/adjustments', 'owner', {
    variantId,
    delta: 2,
    reason: 'Test restock',
  })
  assert.equal(await quote('alice', 'UTANG'), undefined)
  await db.collection('credit').insertOne({
    _id: 'alice',
    approvedLimit: 2000,
    outstanding: 0,
    cycleId: 'cycle',
    agreementId: 'agreement',
    dueDate: '2099-12-31',
    status: 'ACTIVE',
  })
  await db
    .collection('agreements')
    .insertOne({ _id: 'agreement', userId: 'alice', status: 'ACTIVE' })
  await db.collection('methods').insertOne({ type: 'GCASH', active: true })
  const purchase = await call(
    '/orders',
    'alice',
    { mode: 'UTANG', quoteId: await quote('alice', 'UTANG') },
    'credit',
  )
  assert.equal(purchase.status, 201)
  assert.equal(await quote('alice', 'UTANG'), undefined)
  const payment = await call(
    '/payments',
    'alice',
    {
      purpose: 'DEBT_REPAYMENT',
      amount: '5.25',
      targetId: 'cycle',
      method: 'GCASH',
    },
    'payment',
  )
  const form = new FormData()
  form.append('purpose', 'PAYMENT_PROOF')
  const image = await sharp({
    create: { width: 8, height: 8, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer()
  form.append('file', new Blob([image]), 'test.png')
  const file = await call('/files', 'alice', form)
  assert.equal(file.status, 201)
  assert.equal(
    (await call('/files/' + file.data.id + '/download', 'bob')).status,
    404,
  )
  const proof = await call(
    '/payments/' + payment.data.id + '/proof',
    'alice',
    { fileId: file.data.id, reference: 'TEST' },
    'proof',
  )
  assert.equal(proof.data.status, 'PENDING')
  assert.equal((await call('/me/credit', 'alice')).data.outstanding, 12.35)
  const confirm = () =>
    call(
      '/owner/payments/' + payment.data.id + '/confirm',
      'owner',
      {},
      'confirm',
    )
  const confirmations = await Promise.all([confirm(), confirm()])
  assert.deepEqual(
    confirmations.map((r) => r.status),
    [200, 200],
  )
  assert.equal((await call('/me/credit', 'alice')).data.outstanding, 7.1)
  assert.equal(
    await db.collection('ledger').countDocuments({ kind: 'REPAYMENT' }),
    1,
  )
  const report = (await call('/owner/dashboard', 'owner')).data
  assert.equal(report.netSales, 24.7)
  assert.equal(report.verifiedCollections, 5.25)

  const path = '/owner/variants/' + variantId
  const edit = {
    version: 0,
    label: 'Family',
    unit: 'bag',
    price: '99.95',
    criticalThreshold: 0,
    lowThreshold: 1,
  }
  assert.equal(
    (await call(path, 'alice', edit, undefined, 'PATCH')).status,
    403,
  )
  assert.equal(
    (await call(path, 'owner', { ...edit, targetStock: 0 }, undefined, 'PATCH'))
      .status,
    400,
  )
  assert.equal(
    (await call(path, 'owner', edit, undefined, 'PATCH')).status,
    204,
  )
  assert.equal(
    (await call(path, 'owner', edit, undefined, 'PATCH')).status,
    409,
  )
  const adjustment = { variantId, delta: 5, reason: 'Delivery' }
  for (let i = 0; i < 2; i++) {
    assert.equal(
      (
        await call(
          '/owner/inventory/adjustments',
          'owner',
          adjustment,
          'delivery',
        )
      ).status,
      204,
    )
  }
  const updated = (await call('/products?category=rice')).data.content[0]
    .variants[0]
  assert.equal(updated.price, 99.95)
  assert.equal(updated.stockQty, 6)
  assert.equal(updated.label, 'Family')
  assert.equal(updated.targetStock, undefined)
  const movements = (await call(path + '/movements', 'owner')).data
  assert.equal(movements.filter((row) => row.reason === 'Delivery').length, 1)
  assert.equal(
    (await call('/me/orders/' + order.id, users[winner])).data.items[0]
      .unitPrice,
    12.35,
  )
})
