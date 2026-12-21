import { eq } from 'drizzle-orm'

import type { GroupId } from '../db/schema'
import type { GroupDto } from '../types'

import { db } from '../db'
import { categoriesQuery } from '../db/queries'
import { groups } from '../db/schema'

class GroupRepo {
  async getOne(id: GroupId): Promise<GroupDto> {
    const model = await db.query.groups.findFirst({
      where: eq(groups.id, id),
      with: { categories: categoriesQuery },
    })
    if (!model) throw new Error(`Group with id '${id}' does not exist`)
    return model
  }

  async getAll(): Promise<GroupDto[]> {
    return db.query.groups.findMany({
      with: { categories: categoriesQuery },
      orderBy: groups => groups.order,
    })
  }
}

export const groupRepo = new GroupRepo()
