import { expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'

import { reorder } from '../server/db/order'
import * as schema from '../server/db/schema'

test('moves and removes projects within one category across position 1000', async () => {
  const db = drizzle({ connection: { url: 'file::memory:' }, schema, casing: 'snake_case' })
  const { projects } = schema
  const scope = eq(projects.categoryId, 1)
  try {
    await db.run('CREATE TABLE projects (id INTEGER PRIMARY KEY, category_id INTEGER, "order" INTEGER, UNIQUE(category_id, "order"))')
    await db.run(`WITH RECURSIVE positions(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM positions WHERE n < 1001)
      INSERT INTO projects SELECT n, 1, n FROM positions UNION ALL SELECT 1002, 2, 1`)
    await db.transaction(async (tx) => {
      const ids = async () => (await tx.select({ id: projects.id }).from(projects).where(scope).orderBy(projects.order)).map(row => row.id)
      await reorder(tx, projects, scope, 1, 1001)
      expect((await ids()).slice(-3)).toEqual([1000, 1001, 1])
      await reorder(tx, projects, scope, 1001, 1)
      expect((await ids()).slice(0, 3)).toEqual([1, 2, 3])
      await tx.delete(projects).where(eq(projects.id, 2))
      await reorder(tx, projects, scope, 2)
      expect(await tx.select({ order: projects.order }).from(projects).orderBy(projects.id).limit(3)).toEqual([{ order: 1 }, { order: 2 }, { order: 3 }])
      expect(await tx.select({ order: projects.order }).from(projects).where(eq(projects.id, 1002))).toEqual([{ order: 1 }])
      await expect(reorder(tx, projects, scope, 1, 1001)).rejects.toThrow('out of range')
    })
  }
  finally {
    db.$client.close()
  }
})
