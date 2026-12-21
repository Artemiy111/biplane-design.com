import { sql } from 'drizzle-orm'

import { env } from '../utils/env'
import { categories, images, projects } from './schema'

export const imageExtras = {
  url: sql<string>`${env.ENDPOINT_URL} || '/' || ${env.BUCKET_NAME} || '/' || ${images.projectId} || '/' || ${images.id}`.as('url'),
}

export const imagesQuery = { extras: imageExtras, orderBy: images.order }
export const projectsQuery = { with: { images: imagesQuery }, orderBy: projects.order }
export const categoriesQuery = { with: { projects: projectsQuery }, orderBy: categories.order }
