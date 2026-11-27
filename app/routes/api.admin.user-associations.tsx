import type { LoaderFunctionArgs } from "react-router"
import { requireAuth } from "~/lib/auth.server"
import { prisma } from "~/lib/prisma.server"
import { findUserAssociations } from "~/lib/user-associations.server"

// Read-only: lists what still points at a user so the admin can deal with it
// before deleting the account. Only admins can delete users, so only admins
// may look this up.
export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireAuth(request)
  if (user.role.name !== "ADMIN") {
    return Response.json({ error: "Forbidden" }, { status: 403 })
  }

  const userId = (new URL(request.url).searchParams.get("userId") || "").trim()
  if (!userId) {
    return Response.json({ error: "User is required" }, { status: 400 })
  }

  try {
    const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
    if (!target) {
      return Response.json({ error: "User not found" }, { status: 404 })
    }
    return Response.json({ associations: await findUserAssociations(userId) })
  } catch (error) {
    console.error("Failed to load user associations:", userId, error)
    return Response.json({ error: "Could not check this user's linked records. Please try again." }, { status: 500 })
  }
}
