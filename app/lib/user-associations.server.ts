import type { Prisma } from "@prisma/client"
import { prisma } from "~/lib/prisma.server"
import {
  ASSOCIATION_LIST_LIMIT,
  toAssociationGroup,
  validateUserDeletion,
  type AssociationRow,
  type UserAssociations,
} from "~/lib/user-associations"

type Db = Prisma.TransactionClient | typeof prisma

// Only the columns the delete dialog shows are read, never each record's full
// JSON payload. Window counts cover every match, not just the LIMITed page.

function findShipmentPlans(db: Db, userId: string) {
  return db.$queryRaw<AssociationRow[]>`
    SELECT id,
      data->>'reference_number' AS "referenceNumber",
      data->>'booking_status' AS status,
      ("userId" = ${userId}) AS "isCreator",
      ("salesPersonId" IS NOT NULL AND "salesPersonId" = ${userId}) AS "isSalesPerson",
      false AS "isAssignee",
      COUNT(*) OVER () AS total,
      COUNT(*) FILTER (WHERE "userId" = ${userId}) OVER () AS "createdTotal"
    FROM shipment_plans
    WHERE "userId" = ${userId} OR "salesPersonId" = ${userId}
    ORDER BY "createdAt" DESC
    LIMIT ${ASSOCIATION_LIST_LIMIT}`
}

// Assignments and bookings may not carry their own reference_number, so fall
// back to the reference of the plan linked to them.
function findShipmentAssignments(db: Db, userId: string) {
  return db.$queryRaw<AssociationRow[]>`
    SELECT sa.id,
      COALESCE(sa.data->>'reference_number', sp.data->>'reference_number') AS "referenceNumber",
      sa.data->>'carrier_booking_status' AS status,
      (sa."userId" = ${userId}) AS "isCreator",
      false AS "isSalesPerson",
      (sa."assignBookingId" IS NOT NULL AND sa."assignBookingId" = ${userId}) AS "isAssignee",
      COUNT(*) OVER () AS total,
      COUNT(*) FILTER (WHERE sa."userId" = ${userId}) OVER () AS "createdTotal"
    FROM shipment_assignments sa
    LEFT JOIN shipment_plans sp ON sp."shipmentAssignmentId" = sa.id
    WHERE sa."userId" = ${userId} OR sa."assignBookingId" = ${userId}
    ORDER BY sa."createdAt" DESC
    LIMIT ${ASSOCIATION_LIST_LIMIT}`
}

function findLinerBookings(db: Db, userId: string) {
  return db.$queryRaw<AssociationRow[]>`
    SELECT lb.id,
      COALESCE(lb.data->>'reference_number', sp.data->>'reference_number') AS "referenceNumber",
      lb.data->>'carrier_booking_status' AS status,
      (lb."userId" = ${userId}) AS "isCreator",
      false AS "isSalesPerson",
      (lb."assignBookingId" IS NOT NULL AND lb."assignBookingId" = ${userId}) AS "isAssignee",
      COUNT(*) OVER () AS total,
      COUNT(*) FILTER (WHERE lb."userId" = ${userId}) OVER () AS "createdTotal"
    FROM liner_bookings lb
    LEFT JOIN shipment_plans sp ON sp."linerBookingId" = lb.id
    WHERE lb."userId" = ${userId} OR lb."assignBookingId" = ${userId}
    ORDER BY lb."createdAt" DESC
    LIMIT ${ASSOCIATION_LIST_LIMIT}`
}

type DeleteUserResult = { deleted: { name: string; email: string } } | { error: string }

// Checks and deletes in one transaction. The FOR UPDATE lock on the user row
// conflicts with the key-share lock any new plan/assignment/booking insert
// takes on it, so nothing can be linked between the check and the delete.
export async function deleteUserIfAllowed(userId: string, acknowledged: boolean): Promise<DeleteUserResult> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
    const target = await tx.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
    if (!target) return { error: "User not found" }

    const deletionError = validateUserDeletion(await findUserAssociations(userId, tx), acknowledged)
    if (deletionError) return { error: deletionError }

    await tx.user.delete({ where: { id: userId } })
    return { deleted: target }
  }, { maxWait: 10_000, timeout: 20_000 })
}

export async function findUserAssociations(userId: string, db: Db = prisma): Promise<UserAssociations> {
  const [plans, assignments, bookings, unmappingRequestsRaised, unmappingRequestsOnCreatedPlans] = await Promise.all([
    findShipmentPlans(db, userId),
    findShipmentAssignments(db, userId),
    findLinerBookings(db, userId),
    db.individualEquipmentUnmappingRequest.count({ where: { requestedBy: userId } }),
    db.individualEquipmentUnmappingRequest.count({ where: { shipmentPlan: { userId } } }),
  ])
  return {
    shipmentPlans: toAssociationGroup(plans),
    shipmentAssignments: toAssociationGroup(assignments),
    linerBookings: toAssociationGroup(bookings),
    unmappingRequestsRaised,
    unmappingRequestsOnCreatedPlans,
  }
}
