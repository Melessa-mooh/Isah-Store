import { explain } from './restock.mjs'
import { startSession } from './google-auth.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { MongoClient } from 'mongodb'
import { createStore, registerAccount } from './store.mjs'
import sharp from 'sharp'
import { generateSecret, generate } from 'otplib'
import { PDFDocument } from 'pdf-lib'

test('Store API against isolated MongoDB', async (t) => {
  const rs = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const client = await MongoClient.connect(rs.getUri())
  const db = client.db('isah_store')
  await db.collection('users').insertMany([
    { _id: 'owner', legalName: 'owner', role: 'OWNER' },
    { _id: 'bob', legalName: 'bob' },
  ])
  const cookies = new Map()
  for (const id of ['owner', 'alice', 'bob'])
    cookies.set(id, 'isah_session=' + (await startSession(db, id)))
  const env = { MONGODB_URI: rs.getUri() }
  const app = createStore(env)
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
  assert.equal(
    await registerAccount(db, {
      id: 'alice',
      legalName: 'alice',
      role: 'OWNER',
    }),
    'CUSTOMER',
  )
  assert.equal((await call('/me', 'bob')).data.role, 'CUSTOMER')
  assert.equal(
    await registerAccount(db, { id: 'owner', legalName: 'owner' }),
    'OWNER',
  )
  cookies.set('logout', 'isah_session=' + (await startSession(db, 'alice')))
  assert.equal((await call('/me', 'logout')).status, 200)
  assert.equal((await call('/auth/logout', 'logout', {})).status, 204)
  assert.equal((await call('/me', 'logout')).status, 401)
  assert.equal((await call('/owner/dashboard')).status, 401)
  assert.equal((await call('/owner/dashboard', 'alice')).status, 403)
  assert.equal((await call('/products')).data.content.length, 0)
  for (const path of [
    'inventory',
    'customers',
    'orders',
    'payments',
    'notifications',
    'credit/applications',
  ])
    assert.equal((await call('/owner/' + path, 'alice')).status, 403)
  for (const path of [
    'products',
    'categories',
    'inventory/adjustments',
    'inventory/restock-plan',
  ])
    assert.equal(
      (await call('/owner/' + path, 'alice', { role: 'OWNER' })).status,
      403,
    )
  assert.equal(
    (await call('/me', 'alice', { role: 'OWNER' }, null, 'PATCH')).status,
    404,
  )
  assert.equal((await call('/me', 'alice')).data.role, 'CUSTOMER')
  assert.equal((await call('/me/orders', 'owner')).status, 200)
  await db
    .collection('users')
    .updateOne({ _id: 'owner' }, { $set: { role: 'CUSTOMER' } })
  assert.equal((await call('/owner/dashboard', 'owner')).status, 403)
  await db
    .collection('users')
    .updateOne({ _id: 'owner' }, { $set: { role: 'OWNER' } })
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
  assert.equal(
    (await call('/owner/inventory', 'owner')).data.content[0].quantity,
    0,
  )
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
  const reviewPath = '/owner/payments/' + payment.data.id + '/confirm'
  assert.equal((await call(reviewPath, 'owner', {}, 'empty-match')).status, 400)
  assert.equal(
    (
      await call(
        reviewPath,
        'owner',
        {
          settlementReference: 'OTHER',
          receivedAmount: '5.25',
          checkedStatement: true,
        },
        'mismatch',
      )
    ).status,
    409,
  )
  assert.equal((await call(reviewPath, 'alice', {}, 'self')).status, 403)
  const confirm = () =>
    call(
      '/owner/payments/' + payment.data.id + '/confirm',
      'owner',
      {
        settlementReference: 'TEST',
        receivedAmount: '5.25',
        checkedStatement: true,
      },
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

  await t.test(
    'full repayment restores the eligible limit and preserves restrictions',
    async () => {
      const credit = async () => (await call('/me/credit', 'alice')).data
      assert.equal((await credit()).usableCredit, 12.9)
      const accounts = db.collection('credit')
      await accounts.updateOne(
        { _id: 'alice' },
        { $set: { dueDate: '2001-01-01' } },
      )
      assert.equal((await credit()).usableCredit, 0)
      await accounts.updateOne(
        { _id: 'alice' },
        { $set: { dueDate: '2099-12-31' } },
      )
      await db
        .collection('methods')
        .insertOne({ type: 'BANK_TRANSFER', active: true })
      const pay = (amount) =>
        call(
          '/payments',
          'alice',
          {
            purpose: 'DEBT_REPAYMENT',
            targetId: 'cycle',
            method: 'BANK_TRANSFER',
            amount,
          },
          'bank-' + amount,
        )
      assert.equal((await pay('-1')).status, 400)
      assert.equal((await pay('7.11')).status, 409)
      const bank = (await pay('7.10')).data
      const receipt = (await call('/files', 'alice', form)).data
      const path = '/payments/' + bank.id
      assert.equal(
        (
          await call(
            path + '/proof',
            'alice',
            {
              fileId: receipt.id,
              reference: 'BANKTEST',
            },
            'bank-proof',
          )
        ).data.status,
        'PENDING',
      )
      assert.equal(
        (
          await call(
            '/owner' + path + '/confirm',
            'owner',
            {
              settlementReference: 'banktest',
              receivedAmount: '7.10',
              checkedStatement: true,
            },
            'bank-confirm',
          )
        ).data.status,
        'VERIFIED',
      )
      assert.equal((await credit()).outstanding, 0)
      assert.equal((await credit()).usableCredit, 20)
      assert.ok(await quote('alice', 'UTANG'))
      assert.equal(
        (await db.collection('files').findOne({ _id: receipt.id })).expires,
        undefined,
      )
      await db
        .collection('agreements')
        .updateOne({ _id: 'agreement' }, { $set: { status: 'EXPIRED' } })
      assert.equal((await credit()).usableCredit, 0)
      assert.equal(await quote('alice', 'UTANG'), undefined)
    },
  )

  await t.test(
    'cash pickup needs one owner receipt and full payment',
    async () => {
      const path = '/owner/orders/' + order.id
      const change = (status) =>
        call(path + '/status', 'owner', { status }, null, 'PATCH')
      for (const step of ['PREPARING', 'READY'])
        assert.equal((await change(step)).status, 204)
      assert.equal((await change('COMPLETED')).status, 409)
      const body = { amount: '12.35', note: 'Synthetic pickup' }
      const collect = (key) => call(path + '/cash-payment', 'owner', body, key)
      assert.equal((await collect('missing')).status, 400)
      body.evidenceFileId = (await call('/files', 'owner', form)).data.id
      assert.equal((await collect('walkin')).status, 200)
      assert.equal((await collect('walkin')).status, 200)
      assert.equal((await collect('repeat')).status, 409)
      assert.equal((await change('COMPLETED')).status, 204)
    },
  )

  await t.test('session expiry is enforced before TTL cleanup', async () => {
    const token = await startSession(db, 'expired')
    cookies.set('expired', 'isah_session=' + token)
    await db
      .collection('sessions')
      .updateOne(
        { accountId: 'expired' },
        { $set: { accountId: 'alice', expires: new Date(0) } },
      )
    assert.equal((await call('/me', 'expired')).status, 401)
    const response = await fetch(base + '/health')
    assert.ok(response.headers.has('content-security-policy'))
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    assert.ok(response.headers.has('ratelimit'))
  })

  await t.test(
    'identity review, private agreement and approved cancellation cases',
    async () => {
      await db
        .collection('users')
        .updateOne(
          { _id: 'bob' },
          { $set: { email: 'fixture@example.invalid' } },
        )
      const application = new FormData()
      application.set('photo', new Blob([image]), 'photo.png')
      application.set('consent', 'yes')
      application.set('requestedLimit', '100')
      application.set('requestedDueDate', '2099-12-31')
      assert.equal(
        (await call('/me/credit/apply', 'bob', application)).status,
        204,
      )
      assert.equal(
        (await call('/me/credit/apply', 'bob', application)).status,
        409,
      )
      const row = (await call('/me/credit/application', 'bob')).data
      const review = '/owner/credit/applications/' + row.id
      assert.equal((await call(review + '/photo', 'alice')).status, 403)
      assert.equal((await call(review + '/photo', 'owner')).status, 200)
      assert.equal(
        (
          await call(review + '/review', 'owner', {
            decision: 'OFFER',
            approvedLimit: '50',
            dueDate: '2099-12-31',
            identityVerified: true,
          })
        ).status,
        204,
      )
      assert.equal((await call(review + '/photo', 'owner')).status, 404)
      const signature = new FormData()
      signature.set('signature', new Blob([image]), 'signature.png')
      signature.set('accept', 'yes')
      assert.equal(
        (
          await call(
            '/me/credit/applications/' + row.id + '/sign',
            'bob',
            signature,
          )
        ).status,
        204,
      )
      assert.equal(
        (await call('/me/agreements/' + row.id + '/download', 'alice')).status,
        404,
      )
      assert.equal(
        (await call('/me/agreements/' + row.id + '/download', 'bob')).status,
        200,
      )
      assert.equal(
        (await call('/owner/agreements/' + row.id + '/download', 'owner'))
          .status,
        200,
      )
      const file = await db.collection('agreements').findOne({ _id: row.id })
      assert.equal((await PDFDocument.load(file.pdf.buffer)).getPageCount(), 1)
      const cancel = (id, key) =>
        call(
          '/owner/orders/' + id + '/cancel',
          'owner',
          { reason: 'Duplicate pickup' },
          key,
        )
      assert.equal((await cancel(order.id, 'completed')).status, 409)
      assert.equal((await cancel(purchase.data.id, 'repaid')).status, 409)
      for (const mode of ['CASH', 'UTANG']) {
        const quoted = await quote('bob', mode)
        const placed = await call(
          '/orders',
          'bob',
          {
            mode,
            quoteId: quoted,
            ...(mode === 'CASH' ? { paymentMethod: 'CASH' } : {}),
          },
          'new' + mode,
        )
        assert.equal(placed.status, 201)
        const target = placed.data.id
        assert.equal((await cancel(target, 'cancel')).status, 200)
        assert.equal((await cancel(target, 'cancel')).status, 200)
        assert.equal((await cancel(target, 'again')).status, 409)
        assert.equal((await call('/me/credit', 'bob')).data.outstanding, 0)
        assert.equal(
          (await call('/owner/inventory', 'owner')).data.content[0].quantity,
          1,
        )
      }
      assert.equal(
        await db.collection('ledger').countDocuments({ kind: 'REVERSAL' }),
        1,
      )
    },
  )

  await t.test(
    'customer gift threshold, single claim and receiving settings',
    async () => {
      const result = await call(
        '/owner/campaigns',
        'owner',
        { campaignName: 'Christmas', minimumStars: 3, endDate: '2099-12-31' },
        'gift',
      )
      const target = '/owner/campaigns/' + result.data.id
      const award = () =>
        call(target + '/stars', 'owner', { userId: 'bob', stars: 3 }, 'award')
      const claim = () => call(target + '/claim', 'owner', { userId: 'bob' })
      assert.equal((await claim()).status, 409)
      assert.equal((await award()).data.status, 'ELIGIBLE')
      assert.equal((await award()).data.stars, 3)
      assert.equal((await claim()).status, 204)
      assert.equal((await claim()).status, 409)
      assert.equal(
        (await call('/me/gifts', 'bob')).data.content[0].status,
        'CLAIMED',
      )
      assert.equal(
        (
          await call('/owner/payment-methods', 'owner', {
            type: 'GCASH',
            recipientDisplay: 'Test account',
            active: true,
          })
        ).status,
        204,
      )
      assert.ok(
        (await call('/payment-methods', 'bob')).data.some(
          (method) => method.recipientDisplay === 'Test account',
        ),
      )
    },
  )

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

  await t.test(
    'owner factor rotates a limited session and prevents replay',
    async () => {
      env.OWNER_TOTP_owner = generateSecret()
      try {
        const pending = async () =>
          cookies.set(
            'challenge',
            'isah_session=' +
              (await startSession(db, 'owner', { pending: true })),
          )
        await pending()
        assert.equal((await call('/owner/dashboard', 'challenge')).status, 401)
        assert.equal((await call('/owner/dashboard', 'owner')).status, 401)
        const token = await generate({ secret: env.OWNER_TOTP_owner })
        const verify = () => call('/auth/owner-factor', 'challenge', { token })
        assert.equal((await verify()).status, 204)
        assert.equal((await verify()).status, 401)
        await pending()
        assert.equal((await verify()).status, 403)
      } finally {
        delete env.OWNER_TOTP_owner
      }
    },
  )

  await t.test(
    'PDF delivery requires owner review and is applied once',
    async () => {
      const pdf = await PDFDocument.create()
      const sheet = pdf.addPage()
      sheet.drawText('Variant ID | Quantity received', {
        x: 30,
        y: 660,
        size: 11,
      })
      sheet.drawText(variantId + ' | 2', { x: 30, y: 640, size: 11 })
      const body = new FormData()
      body.set('file', new Blob([await pdf.save()]), 'delivery.pdf')
      const path = '/owner/inventory/import'
      assert.equal((await call(path, 'alice', body)).status, 403)
      const preview = await call(path, 'owner', body)
      assert.equal(preview.status, 200)
      assert.equal(preview.data.rows[0].quantity, 2)
      const stock = async () =>
        (await call('/owner/inventory', 'owner')).data.content[0].quantity
      assert.equal(await stock(), 6)
      const receive = (key) =>
        call(path + '/confirm', 'owner', { token: preview.data.token }, key)
      assert.equal((await receive('delivery')).status, 200)
      assert.equal((await receive('delivery')).status, 200)
      assert.equal((await receive('again')).status, 409)
      assert.equal(await stock(), 8)
    },
  )
})

test('AI classifications exclude free text and never change quantities', async () => {
  const env = { OPENAI_API_KEY: 'test-only', OPENAI_MODEL: 'test-only' }
  const rows = [
    {
      quantity: 0,
      targetStock: 8,
      lowThreshold: 3,
      criticalThreshold: 1,
      reason: 'Zero.',
      productName: 'PRIVATE',
      suggestedQuantity: 8,
    },
  ]
  let sent
  const service = (code) => async (url, opts) => {
    sent = opts.body
    return Response.json({
      output: [
        { content: [{ type: 'output_text', text: JSON.stringify([code]) }] },
      ],
    })
  }
  assert.equal(await explain(rows, env, service('LOW')), false)
  assert.equal(await explain(rows, env, service('EMPTY')), true)
  assert.equal(sent.includes('PRIVATE'), false)
  assert.equal(
    await explain(rows, env, async () => {
      throw Error('Offline')
    }),
    false,
  )
  assert.equal(rows[0].suggestedQuantity, 8)
})
