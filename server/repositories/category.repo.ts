import { eq } from 'drizzle-orm'

import type { CategoryId } from '../db/schema'
import type { CategoryDto } from '../types'

import { db } from '../db'
import { categoriesQuery } from '../db/queries'
import { categories } from '../db/schema'

class CategoryRepo {
  async getOne(id: CategoryId): Promise<CategoryDto> {
    const model = await db.query.categories.findFirst({
      where: eq(categories.id, id),
      with: categoriesQuery.with,
    })
    if (!model) throw new Error(`Could not find category with id '${id}'`)
    return model
  }

  async getAll(): Promise<CategoryDto[]> {
    return db.query.categories.findMany(categoriesQuery)
  }
}

export const categoryRepo = new CategoryRepo()
