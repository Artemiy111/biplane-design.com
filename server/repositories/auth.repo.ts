import type { H3Event } from 'h3'

import { TRPCError } from '@trpc/server'
import { hash, verify } from 'argon2'

import type { LoginDto, RegisterDto } from '~~/src/shared/config/validation/auth'

import { sessionRepo } from './session.repo'
import { userRepo } from './user.repo'

export function setSessionCookie(event: H3Event, token: string, expires: Date) {
  setCookie(event, 'token', token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires,
    secure: !import.meta.dev,
  })
}

async function startSession(event: H3Event, userId: number) {
  const token = sessionRepo.generateSessionToken()
  const session = await sessionRepo.createSession(token, userId)
  setSessionCookie(event, token, session.expiresAt)
}

class AuthRepo {
  async login(dto: LoginDto, event: H3Event) {
    const existingUser = await userRepo.getByUsername(dto.username)
    if (!existingUser) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Неверные данные' })

    const isValidPassword = await verify(existingUser.passwordHash, dto.password)
    if (!isValidPassword) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Неверные данные' })

    await startSession(event, existingUser.id)
  }

  async register(dto: RegisterDto, event: H3Event) {
    const passwordHash = await hash(dto.password)
    const createdUser = await userRepo.create({
      username: dto.username,
      passwordHash,
    })
    await startSession(event, createdUser.id)
  }

  async logout(event: H3Event, sessionId: string) {
    await sessionRepo.deleteSession(sessionId)
    deleteCookie(event, 'token')
  }
}

export const authRepo = new AuthRepo()
