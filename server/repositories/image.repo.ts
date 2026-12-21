import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { eq } from 'drizzle-orm'

import type { ImageId, ProjectId } from '../db/schema'
import type { CreateImageDto, ImageDto, UpdateImageDto } from '../types'

import { db } from '../db'
import { reorder } from '../db/order'
import { imageExtras } from '../db/queries'
import { images } from '../db/schema'
import { env } from '../utils/env'
import { s3 } from '../utils/s3'

const getKey = (projectId: ProjectId, filename: string) => `${projectId}/${filename}`

class ImageRepo {
  async getOne(id: ImageId): Promise<ImageDto> {
    const model = await db.query.images.findFirst({
      where: eq(images.id, id),
      extras: imageExtras,
    })
    if (!model) throw new Error(`Could not get image with id '${id}'`)
    return model
  }

  async create(dto: CreateImageDto): Promise<ImageDto> {
    const filename = `${crypto.randomUUID()}.${dto.file.type.split('/').at(-1)}`

    await s3.send(new PutObjectCommand({
      Bucket: env.BUCKET_NAME,
      Key: getKey(dto.projectId, filename),
      Body: Buffer.from(await dto.file.arrayBuffer()),
      ContentType: dto.file.type,
    }))

    await db.transaction(async (tx) => {
      const size = await tx.$count(images, eq(images.projectId, dto.projectId))
      await tx.insert(images).values({
        id: filename,
        projectId: dto.projectId,
        alt: dto.file.name,
        fit: dto.fit,
        order: size + 1,
      })
    })

    return this.getOne(filename)
  }

  async update(id: ImageId, dto: UpdateImageDto): Promise<ImageDto> {
    await db.transaction(async (tx) => {
      const model = await tx.query.images.findFirst({ where: eq(images.id, id) })
      if (!model) throw new Error(`Could not get image with id '${id}'`)

      await reorder(tx, images, eq(images.projectId, model.projectId), model.order, dto.order)
      await tx.update(images).set({ alt: dto.alt, fit: dto.fit }).where(eq(images.id, id))
    })

    return this.getOne(id)
  }

  async delete(id: ImageId): Promise<void> {
    const model = await db.query.images.findFirst({ where: eq(images.id, id) })
    if (!model) return

    await s3.send(new DeleteObjectCommand({
      Bucket: env.BUCKET_NAME,
      Key: getKey(model.projectId, model.id),
    }))

    await db.transaction(async (tx) => {
      await tx.delete(images).where(eq(images.id, id))
      await reorder(tx, images, eq(images.projectId, model.projectId), model.order)
    })
  }
}

export const imageRepo = new ImageRepo()
