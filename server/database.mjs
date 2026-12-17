import { MongoClient } from 'mongodb'

const categories = [
  'Canned Goods',
  'Rice',
  'Drinks',
  'Baby Diapers',
  'Vegetables',
  'Medicine',
  'Eggs',
  'Snacks and Candy',
  'Cooking Needs',
  'Alcohol',
  'Soft Drinks',
  "Children's Drinks",
]
export async function connect(uri, database) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 })
  try {
    await client.connect()
    const db = client.db(database || 'isah_store')
    const hello = await db.command({ hello: 1 })
    if (!hello.setName && hello.msg !== 'isdbgrid')
      throw Error('MongoDB replica set required')
    for (const table of [
      'categories',
      'products',
      'users',
      'orders',
      'quotes',
      'payments',
      'requests',
      'audit',
      'notifications',
      'files',
      'movements',
      'ledger',
      'credit',
      'agreements',
      'applications',
      'methods',
      'gifts',
      'recommendations',
    ]) {
      await db.collection(table).createIndex({ createdAt: -1 })
    }
    // Preserve existing grants and disabled accounts on older installations.
    await db.collection('users').updateMany(
      { role: { $exists: false } }, { $set: { role: 'CUSTOMER' } },
    )
    await db.collection('users').updateMany(
      { status: { $exists: false } }, { $set: { status: 'ACTIVE' } },
    )
    for (const table of ['orders', 'notifications', 'payments', 'ledger']) {
      await db.collection(table).createIndex({ userId: 1, createdAt: -1 })
    }
    await db
      .collection('quotes')
      .createIndex({ expires: 1 }, { expireAfterSeconds: 0 })
    await db
      .collection('payments')
      .createIndex(
        { method: 1, reference: 1 },
        {
          unique: true,
          partialFilterExpression: {
            reference: { $type: 'string' },
            status: 'VERIFIED',
          },
        },
      )
    await db
      .collection('products')
      .createIndex({ 'variants._id': 1 }, { unique: true })
    await db.collection('categories').bulkWrite(
      categories.map((name, index) => ({
        updateOne: {
          filter: { _id: name.toLowerCase().replaceAll(' ', '-') },
          update: {
            $setOnInsert: {
              name,
              parentId: index >= 9 ? 'drinks' : null,
              active: true,
            },
          },
          upsert: true,
        },
      })),
    )
    return db
  } catch (error) {
    await client.close()
    throw error
  }
}
