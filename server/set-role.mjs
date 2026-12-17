import { MongoClient } from 'mongodb'

const [id, role] = process.argv.slice(2)
if (!/^google:[0-9]+$/.test(id) || !['OWNER', 'CUSTOMER'].includes(role))
  throw Error('Expected a verified google: subject ID and OWNER or CUSTOMER.')
if (!process.env.MONGODB_URI) throw Error('Missing MONGODB_URI.')
const client = new MongoClient(process.env.MONGODB_URI)
try {
  const db = client.db(process.env.MONGODB_DB || 'isah_store')
  await client.withSession((session) =>
    session.withTransaction(async () => {
      const users = db.collection('users')
      const result = await users.updateOne(
        { _id: id, status: 'ACTIVE' },
        { $set: { role, roleUpdatedAt: new Date() } },
        { session },
      )
      if (!result.matchedCount)
        throw Error('No active account with this subject ID.')
      await db.collection('sessions').deleteMany({ accountId: id }, { session })
      await db
        .collection('audit')
        .insertOne(
          {
            action: 'ADMIN_ROLE_CHANGE',
            userId: id,
            role,
            createdAt: new Date(),
          },
          { session },
        )
    }),
  )
  console.log('Account role confirmed as', role)
} finally {
  await client.close()
}
