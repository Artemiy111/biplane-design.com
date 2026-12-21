import { and, between, eq, gt, lt, type SQL, sql } from 'drizzle-orm'

import type { DbTransaction } from './index'
import type { images, projects } from './schema'

// Omit "to" to close the gap after deletion or a change of parent.
export async function reorder(
  tx: DbTransaction,
  table: typeof projects | typeof images,
  scope: SQL,
  from: number,
  to?: number,
) {
  if (to === from) return
  const { order } = table
  if (to !== undefined && (!Number.isInteger(to) || to < 1 || to > await tx.$count(table, scope))) {
    throw new Error('New order is out of range')
  }

  // Stage the affected range as negative positions to avoid SQLite UNIQUE collisions.
  const range = to === undefined ? gt(order, from) : between(order, Math.min(from, to), Math.max(from, to))
  await tx.update(table).set({ order: sql`-${order}` }).where(and(scope, range))

  const shifted = sql`-${order} + ${to !== undefined && to < from ? 1 : -1}`
  const position = to === undefined ? shifted : sql`case when ${order} = ${-from} then ${to} else ${shifted} end`
  await tx.update(table).set({ order: position }).where(and(scope, lt(order, 0)))
}
