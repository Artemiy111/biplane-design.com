import { DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'
import { eq } from 'drizzle-orm'

import type { ProjectId } from '../db/schema'
import type { CreateProjectDto, ProjectDto, UpdateProjectDto } from '../types'

import { db } from '../db'
import { reorder } from '../db/order'
import { projectsQuery } from '../db/queries'
import { projects } from '../db/schema'
import { env } from '../utils/env'
import { s3 } from '../utils/s3'

class ProjectRepo {
  async getOne(id: ProjectId): Promise<ProjectDto> {
    const model = await db.query.projects.findFirst({
      where: eq(projects.id, id),
      with: projectsQuery.with,
    })
    if (!model) throw new Error(`Could not get project with id '${id}'`)
    return model
  }

  async getOneBySlug(slug: string): Promise<ProjectDto> {
    const model = await db.query.projects.findFirst({
      where: eq(projects.slug, slug),
      with: projectsQuery.with,
    })
    if (!model) throw new Error(`Could not get project with slug '${slug}'`)
    return model
  }

  async getAll(): Promise<ProjectDto[]> {
    return db.query.projects.findMany(projectsQuery)
  }

  async create(dto: CreateProjectDto): Promise<ProjectDto> {
    const created = await db.transaction(async (tx) => {
      const size = await tx.$count(projects, eq(projects.categoryId, dto.categoryId))
      const [model] = await tx.insert(projects)
        .values({ ...dto, order: size + 1 })
        .returning()

      if (!model) throw new Error('Could not create project')
      return model
    })

    return this.getOne(created.id)
  }

  async update(id: ProjectId, dto: UpdateProjectDto): Promise<ProjectDto> {
    await db.transaction(async (tx) => {
      const model = await tx.query.projects.findFirst({ where: eq(projects.id, id) })
      if (!model) throw new Error(`Could not get project with id '${id}'`)

      const { id: _id, order: _order, ...fields } = dto

      if (dto.categoryId === model.categoryId) {
        await reorder(tx, projects, eq(projects.categoryId, model.categoryId), model.order, dto.order)
        await tx.update(projects).set(fields).where(eq(projects.id, id))
        return
      }

      const size = await tx.$count(projects, eq(projects.categoryId, dto.categoryId))
      await tx.update(projects)
        .set({ ...fields, order: size + 1 })
        .where(eq(projects.id, id))

      await reorder(tx, projects, eq(projects.categoryId, model.categoryId), model.order)
    })

    return this.getOne(id)
  }

  async updateOrder(id: ProjectId, newOrder: number): Promise<void> {
    await db.transaction(async (tx) => {
      const model = await tx.query.projects.findFirst({ where: eq(projects.id, id) })
      if (!model) throw new Error(`Could not get project with id '${id}'`)

      await reorder(tx, projects, eq(projects.categoryId, model.categoryId), model.order, newOrder)
    })
  }

  async delete(id: ProjectId): Promise<void> {
    const model = await db.query.projects.findFirst({ where: eq(projects.id, id) })
    if (!model) return

    await this.deleteImagesDir(id)

    await db.transaction(async (tx) => {
      await tx.delete(projects).where(eq(projects.id, id))
      await reorder(tx, projects, eq(projects.categoryId, model.categoryId), model.order)
    })
  }

  private async deleteImagesDir(projectId: ProjectId): Promise<void> {
    const list = await s3.send(new ListObjectsV2Command({
      Bucket: env.BUCKET_NAME,
      Prefix: `${projectId}/`,
    }))

    const keys = (list.Contents ?? []).flatMap(object => object.Key ? [object.Key] : [])
    await Promise.all(keys.map(Key => s3.send(new DeleteObjectCommand({
      Bucket: env.BUCKET_NAME,
      Key,
    }))))
  }
}

export const projectRepo = new ProjectRepo()
