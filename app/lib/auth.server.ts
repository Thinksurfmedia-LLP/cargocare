import { Authenticator } from "remix-auth";
import { FormStrategy } from "remix-auth-form";
import { sessionStorage } from "./session.server";
import { prisma } from "./prisma.server";
import bcrypt from "bcryptjs";
import { toAuthUser, sessionUserId, type AuthUser } from "./auth-user";

export type { AuthUser } from "./auth-user";

export const authenticator = new Authenticator<AuthUser>(sessionStorage);

authenticator.use(
  new FormStrategy(async ({ form }) => {
    const email = form.get("email") as string;
    const password = form.get("password") as string;

    if (!email || !password) {
      throw new Error("Email and password are required");
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        role: true,
        businessBranch: true
      },
    });

    if (!user) {
      throw new Error("Invalid credentials");
    }

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      throw new Error("Invalid credentials");
    }

    if (!user.isActive) {
      throw new Error("Account is deactivated");
    }

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return toAuthUser(user)!;
  }),
  "form"
);

// The session cookie only identifies the user. Role and business branch are
// re-read from the database on every request, so admin changes apply at once
// and sessions created before a change are never stale.
async function loadSessionUser(request: Request): Promise<AuthUser | null> {
  const session = await sessionStorage.getSession(request.headers.get("Cookie"));
  const userId = sessionUserId(session.get("user"), session.get("userId"));
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: true, businessBranch: true },
  });
  return toAuthUser(user);
}

// Helper function to get user from session
export async function requireAuth(request: Request) {
  const user = await loadSessionUser(request);

  if (!user) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return user;
}

// Helper function to get user from session (returns null if not authenticated)
export async function getUser(request: Request) {
  return loadSessionUser(request);
}
