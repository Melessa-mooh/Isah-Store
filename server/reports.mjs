import { dates, day } from './common.mjs'
import { inventory } from './catalog.mjs'

async function totals(db, table, filter, field) {
  return db
    .collection(table)
    .aggregate([
      { $match: filter },
      { $group: { _id: '$businessDay', amount: { $sum: '$' + field } } },
    ])
    .toArray()
}
async function dashboard(db, query) {
  const period = dates(query)
  const [sales, collections, accounts, stock, pendingOrders, pendingPayments] =
    await Promise.all([
      totals(
        db,
        'orders',
        { ...period, fulfillmentStatus: { $ne: 'CANCELLED' } },
        'total',
      ),
      totals(db, 'payments', { ...period, status: 'VERIFIED' }, 'amount'),
      db
        .collection('credit')
        .aggregate([
          { $match: { outstanding: { $gt: 0 } } },
          {
            $group: {
              _id: null,
              total: { $sum: '$outstanding' },
              overdue: {
                $sum: {
                  $cond: [{ $lt: ['$dueDate', day()] }, '$outstanding', 0],
                },
              },
            },
          },
        ])
        .next(),
      db
        .collection('products')
        .aggregate([
          { $match: { active: true } },
          { $unwind: '$variants' },
          {
            $match: {
              $expr: { $lte: ['$variants.stockQty', '$variants.lowThreshold'] },
            },
          },
          { $count: 'count' },
        ])
        .next(),
      db.collection('orders').countDocuments({
        fulfillmentStatus: { $in: ['PLACED', 'PREPARING', 'READY'] },
      }),
      db.collection('payments').countDocuments({ status: 'PENDING' }),
    ])
  const trend = new Map()
  for (const [key, rows] of [
    ['netSales', sales],
    ['verifiedCollections', collections],
  ]) {
    for (const row of rows) {
      if (!trend.has(row._id))
        trend.set(row._id, {
          date: row._id,
          netSales: 0,
          verifiedCollections: 0,
        })
      trend.get(row._id)[key] = row.amount / 100
    }
  }
  const sum = (rows) => rows.reduce((total, row) => total + row.amount, 0) / 100
  return {
    netSales: sum(sales),
    verifiedCollections: sum(collections),
    outstandingCredit: (accounts?.total ?? 0) / 100,
    overdueBalance: (accounts?.overdue ?? 0) / 100,
    pendingOrders,
    pendingPayments,
    lowStockCount: stock?.count ?? 0,
    trend: [...trend.values()].sort((a, b) => a.date.localeCompare(b.date)),
  }
}
function csvCell(value) {
  const text = String(value ?? '')
  return (
    '"' +
    (/^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" : '') +
    text.replaceAll('"', '""') +
    '"'
  )
}
export function reports(router) {
  router.get('/owner/dashboard', async (req, res) =>
    res.json(await dashboard(req.db, req.query)),
  )
  for (const report of ['sales', 'inventory', 'collections']) {
    router.get('/owner/reports/' + report, async (req, res) => {
      const stock = report === 'inventory'
      const rows = stock
        ? await inventory(req.db)
        : (await dashboard(req.db, req.query)).trend
      if (req.query.format !== 'csv') return res.json(rows)
      const headers = stock
        ? [
            'variantId',
            'productName',
            'variantLabel',
            'categoryName',
            'unit',
            'quantity',
            'criticalThreshold',
            'lowThreshold',
            'targetStock',
            'status',
          ]
        : ['date', report === 'sales' ? 'netSales' : 'verifiedCollections']
      const lines = rows.map((row) =>
        headers.map((key) => csvCell(row[key])).join(','),
      )
      res
        .attachment(report + '.csv')
        .type('text/csv')
        .send('\uFEFF' + [headers.join(','), ...lines].join('\r\n'))
    })
  }
}
