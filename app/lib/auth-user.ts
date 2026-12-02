// Shape of the signed-in user handed to loaders/actions. Pure so it can be unit
// tested without a database.

export type AuthUser = {
  id: string
  email: string
  name: string
  role: {
    id: string
    name: string
  }
  businessBranch?: {
    id: string
    name: string
    code: string
  } | null
}

export interface DbUserForAuth {
  id: string
  email: string
  name: string
  isActive: boolean
  role: { id: string; name: string }
  businessBranch?: { id: string; name: string; code: string } | null
}

// Builds the AuthUser from a database row (with role and businessBranch
// included). Missing or deactivated users are not signed in.
export function toAuthUser(user: DbUserForAuth | null | undefined): AuthUser | null {
  if (!user || !user.isActive) return null
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: {
      id: user.role.id,
      name: user.role.name,
    },
    businessBranch: user.businessBranch
      ? {
          id: user.businessBranch.id,
          name: user.businessBranch.name,
          code: user.businessBranch.code,
        }
      : null,
  }
}

// The session only identifies the user; everything else is re-read from the
// database. Older cookies may hold just "userId" or a "user" snapshot.
export function sessionUserId(sessionUser: unknown, sessionUserIdValue: unknown): string | null {
  const fromUser = (sessionUser as { id?: unknown } | null | undefined)?.id
  if (typeof fromUser === "string" && fromUser) return fromUser
  if (typeof sessionUserIdValue === "string" && sessionUserIdValue) return sessionUserIdValue
  return null
}
