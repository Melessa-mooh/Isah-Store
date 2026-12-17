import { createServer } from 'vite'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { createStore } from '../server/store.mjs'
import { once } from 'node:events'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import assert from 'node:assert/strict'

const rs = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
const app = createStore({
  MONGODB_URI: rs.getUri(),
  APP_ORIGIN: 'http://127.0.0.1:5198',
})
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
process.env.API_PROXY_TARGET = 'http://127.0.0.1:' + server.address().port
const vite = await createServer({ server: { port: 5198, strictPort: true } })
await vite.listen()
let b
try {
  b = await chromium.launch({
    channel: process.platform === 'win32' ? 'msedge' : undefined,
  })
  const p = await b.newPage({ baseURL: 'http://127.0.0.1:5198' })
  p.setDefaultTimeout(12000)
  p.setDefaultNavigationTimeout(45000)
  p.on('pageerror', (e) => console.log(e.message.slice(0, 200)))
  await p.goto('/store')
  const box = p.getByRole('combobox', { name: 'Category' })
  await box.waitFor()
  console.log(
    await p.evaluate(async () => {
      const { routes } = await import('/src/app/routes.tsx')
      const { redirectTo } = await import('/src/features/account/session.tsx')
      let count = 0
      for (const role of ['CUSTOMER', 'OWNER']) {
        const user = { id: 'subject', role }
        function test(path, prior, expected, id = user.id) {
          const result = redirectTo(
            routes,
            path,
            user,
            JSON.stringify({ id, path: prior }),
          )
          if (result !== expected)
            throw Error([role, path, prior, expected, result].join(' '))
          count++
        }
        for (const guest of ['/login', '/register', '/signin']) {
          for (const page of [
            '/',
            '/dashboard',
            '/store?category=drinks',
            '/orders',
            '/profile',
          ])
            test(guest, page, page)
          for (const bad of [
            '//example.com',
            'https://example.com',
            '/signin',
            '/no-such-path',
            '/%2fexample.com',
            '/register',
          ])
            test(guest, bad, role === 'OWNER' ? '/owner' : '/')
          test(guest, '/store', role === 'OWNER' ? '/owner' : '/', 'another')
          test(guest, '/owner', role === 'OWNER' ? '/owner' : '/')
        }
        for (const path of [
          '/owner',
          '/owner/inventory',
          '/OWNER/customers',
          '/owner/unknown',
          '/owner/credit',
        ])
          test(path, '/store', role === 'OWNER' ? null : '/store')
        for (const path of ['/store', '/dashboard', '/profile'])
          test(path, '/', null)
      }
      return count + ' route decisions passed'
    }),
  )
  for (const width of [1440, 768, 390]) {
    await p.setViewportSize({ width, height: 840 })
    await box.click()
    const list = p.getByRole('listbox')
    await p.getByRole('option', { name: 'Alcohol' }).waitFor()
    const options = await list.getByRole('option').allTextContents()
    assert.equal(
      options
        .slice(options.indexOf('Drinks'), options.indexOf('Drinks') + 4)
        .join('|'),
      "Drinks|Alcohol|Children's Drinks|Soft Drinks",
    )
    const r = await list.boundingBox()
    assert(
      r.x >= 0 && r.x + r.width <= width && r.y >= 0 && r.y + r.height <= 841,
    )
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    await box.press('Escape')
    assert.equal(await box.getAttribute('aria-expanded'), 'false')
    await box.click()
    await p.locator('h1').click()
    assert.equal(await box.getAttribute('aria-expanded'), 'false')
    await box.press('Home')
    await box.press('ArrowDown')
    await box.press('Enter')
    await p.waitForURL('**/store?category=baby-diapers')
    await box.click()
    await p.getByRole('option', { name: 'Drinks', exact: true }).click()
    await p.waitForURL('**/store?category=drinks')
    await p.reload()
    await p.waitForFunction(
      () =>
        document.querySelector('[role=combobox]')?.innerText.trim() ===
        'Drinks',
    )
    assert.equal((await box.innerText()).trim(), 'Drinks')
    console.log('dropdown passed', width)
  }
  for (const path of [
    '/dashboard',
    '/owner',
    '/owner/inventory',
    '/profile',
    '/orders',
    '/payments',
    '/credit',
  ]) {
    await p.goto(path)
    await p.waitForURL('**/signin')
    await p.getByText('Continue with Google').waitFor()
    assert.equal(await p.locator('a[href="/owner"]').count(), 0)
  }
  await p.goto('/more')
  await p.getByText('Suggest a product').last().waitFor()
  assert.equal(await p.locator('a[href="/owner"]').count(), 0)
  console.log('guest guards passed')
  const times = []
  for (let i = 0; i < 10; i++)
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        const start = performance.now()
        const r = await fetch(
          'http://127.0.0.1:' + server.address().port + '/api/v1/products',
        )
        assert.equal(r.status, 200)
        await r.json()
        times.push(performance.now() - start)
      }),
    )
  times.sort((a, b) => a - b)
  console.log('40 products p50,p95,max', times[19], times[37], times[39])
  const { startSession } = await import('../server/google-auth.mjs')
  const { MongoClient } = await import('mongodb')
  const dbClient = await MongoClient.connect(rs.getUri())
  try {
    const users = dbClient.db('isah_store').collection('users')
    const origin = 'http://127.0.0.1:5198'
    const signIn = async (id) =>
      p
        .context()
        .addCookies([
          {
            name: 'isah_session',
            value: await startSession(dbClient.db('isah_store'), id),
            url: origin,
            httpOnly: true,
          },
        ])
    await users.insertMany(
      ['alice', 'owner'].map((id) => ({
        _id: id,
        legalName: id,
        status: 'ACTIVE',
        role: id === 'owner' ? 'OWNER' : 'CUSTOMER',
      })),
    )
    await signIn('alice')
    await p.goto('/credit')
    await p.getByText('Submit credit application').waitFor()
    await p.goto('/dashboard')
    await p.locator('.hero').waitFor()
    for (const path of [
      '/signin',
      '/login',
      '/register',
      '/owner',
      '/owner/inventory',
    ]) {
      await p.goto(path)
      await p.waitForURL('**/dashboard')
      await p.locator('.hero').waitFor()
      assert.equal(await p.locator('a[href="/owner"]').count(), 0)
    }
    await p.goto('/store?category=drinks')
    await box.waitFor()
    await p.goto('/login')
    await p.waitForURL('**/store?category=drinks')
    await p.goto('/orders')
    const status = p.getByRole('combobox', { name: 'Pickup status' })
    await status.click()
    await status.press('End')
    await status.press('Enter')
    await p.getByText('Apply filters').click()
    await p.waitForURL('**/orders?status=CANCELLED')
    await p.getByText('Sign out').click()
    await p.waitForURL('**/signin')
    await p.goBack()
    await p.waitForURL('**/signin')
    await p.getByText('Continue with Google').waitFor()
    assert.equal((await p.request.get(origin + '/api/v1/me')).status(), 401)
    await p.goForward()
    await p.waitForURL('**/signin')
    await p.getByText('Continue with Google').waitFor()
    console.log('customer routes, filters, logout and Back passed')
    await signIn('owner')
    await p.setViewportSize({ width: 1440, height: 900 })
    await p.goto('/owner')
    await p.getByTitle('Customer store').waitFor()
    await p.goto('/signin')
    await p.waitForURL('**/owner')
    await p.goto('/owner/inventory')
    await p.getByText('Add product', { exact: true }).click()
    await box.click()
    await p.getByRole('option', { name: 'Alcohol' }).waitFor()
    assert.equal(
      await p
        .getByRole('option', { name: 'Alcohol' })
        .getAttribute('aria-disabled'),
      'true',
    )
    await box.press('Escape')
    assert(await p.locator('dialog').isVisible())
    await box.click()
    await p.getByRole('option', { name: 'Rice', exact: true }).click()
    assert.equal(
      await p
        .locator('dialog form')
        .evaluate((f) => new FormData(f).get('categoryId')),
      'rice',
    )
    await p.keyboard.press('Escape')
    await p.goto('/store')
    await p.getByTitle('Owner workspace').waitFor()
    await p.goto('/owner/inventory')
    await p.getByText('Add product', { exact: true }).waitFor()
    await p.goto('/owner/customers')
    await p.getByText('Christmas gifts and stars').click()
    await p.getByLabel('Campaign and gift name').fill('Holiday grocery bag')
    await p.getByLabel('Stars required').fill('3')
    await p.getByLabel('Claim by').fill('2099-12-31')
    await p.getByRole('button', { name: 'Create campaign' }).click()
    await p.getByText('Saved.', { exact: true }).waitFor()
    await p.getByRole('combobox', { name: 'Campaign' }).click()
    await p.getByRole('option', { name: /Holiday grocery/ }).click()
    await p.getByRole('combobox', { name: 'Customer' }).click()
    await p.getByRole('option', { name: 'alice' }).click()
    await p.getByLabel('Stars to add').fill('3')
    await p.getByRole('button', { name: 'Award stars' }).click()
    await p.getByLabel('Gift handed to customer').check()
    await p.getByRole('button', { name: 'Record gift collection' }).click()
    await p.getByText(/stars.*Claimed/).waitFor()
    const db = dbClient.db('isah_store')
    await db
      .collection('orders')
      .insertOne({
        _id: 'pickup',
        userId: 'alice',
        reference: 'Synthetic pickup',
        mode: 'CASH',
        paymentStatus: 'UNPAID',
        fulfillmentStatus: 'READY',
        total: 1250,
        items: [],
        createdAt: new Date(),
      })
    await p.goto('/owner/orders/pickup')
    const buffer = await sharp({
      create: { width: 8, height: 8, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer()
    await p
      .getByLabel(/Receipt photo/)
      .setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer })
    await p.getByLabel('Pickup note').fill('Test pickup')
    await p.getByRole('checkbox').check()
    await p.getByText('Record cash payment').click()
    await p.getByText('Mark as completed').click()
    await p.getByText('Completed', { exact: true }).waitFor()
    assert.equal(
      await db
        .collection('payments')
        .countDocuments({ targetId: 'pickup', status: 'VERIFIED' }),
      1,
    )
    await p.goto('/owner/inventory')
    await p.getByTitle('Overview').waitFor()
    await p.context().clearCookies()
    await p.getByTitle('Overview').click()
    await p.waitForURL('**/signin')
    await signIn('owner')
    await p.goto('/owner/inventory')
    await p.getByText('Add product', { exact: true }).waitFor()
    await p.evaluate(() =>
      sessionStorage.setItem(
        'isah-last-route',
        JSON.stringify({ id: 'owner', path: '//example.com' }),
      ),
    )
    await p.goto('/register')
    await p.waitForURL('**/owner')
    console.log(
      'owner navigation, modal, disabled and named fields, missing session passed',
    )
  } finally {
    await dbClient.close()
  }
} catch (e) {
  console.error(e.stack.slice(0, 600))
  process.exitCode = 1
} finally {
  await b?.close()
  await vite.close()
  server.close()
  await app.locals.close()
  await rs.stop()
}
