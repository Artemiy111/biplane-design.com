import { sha256 } from '@oslojs/crypto/sha2'
import { encodeBase32LowerCaseNoPadding, encodeHexLowerCase } from '@oslojs/encoding'
import { eq } from 'drizzle-orm'

import { db } from '../db'
import { sessions, users, type SessionDb, type SessionId, type UserDb } from '../db/schema'

const DAY = 24 * 60 * 60 * 1000
const sessionIdFor = (token: string) => encodeHexLowerCase(sha256(new TextEncoder().encode(token)))

export type SessionValidationResult
  = | { session: SessionDb, user: Pick<UserDb, 'id' | 'username'> }
    | { session: null, user: null }

class SessionRepo {
  generateSessionToken(): string {
    const bytes = new Uint8Array(20)
    crypto.getRandomValues(bytes)
    const token = encodeBase32LowerCaseNoPadding(bytes)
    return token
  }

  async createSession(token: string, userId: number): Promise<SessionDb> {
    const sessionId = sessionIdFor(token)
    const session: SessionDb = {
      id: sessionId,
      userId,
      expiresAt: new Date(Date.now() + 30 * DAY),
    }
    await db.insert(sessions).values(session)
    return session
  }

  async validateSessionToken(token: string): Promise<SessionValidationResult> {
    const sessionId = sessionIdFor(token)
    const [found] = await db
      .select({ user: { id: users.id, username: users.username }, session: sessions })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(eq(sessions.id, sessionId))
      .limit(1)

    if (!found) {
      return { session: null, user: null }
    }

    const { user, session } = found
    if (Date.now() >= session.expiresAt.getTime()) {
      await this.deleteSession(session.id)
      return { session: null, user: null }
    }
    if (Date.now() >= session.expiresAt.getTime() - 15 * DAY) {
      session.expiresAt = new Date(Date.now() + 30 * DAY)
      await db
        .update(sessions)
        .set({
          expiresAt: session.expiresAt,
        })
        .where(eq(sessions.id, session.id))
    }
    return { session, user }
  }

  async deleteSession(sessionId: SessionId): Promise<void> {
    await db.delete(sessions).where(eq(sessions.id, sessionId))
  }
}

export const sessionRepo = new SessionRepo()
