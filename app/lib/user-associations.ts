// What still points at a user, checked before the user is deleted. Pure
// helpers so the rules can be shared by the server and the delete dialog and
// unit tested without a database.
//
// Why it matters: plans, assignments and liner bookings reference their
// creator with onDelete: Cascade, so deleting a user silently deletes every
// record they created. Assignees (assignBookingId) are plain ids, so their
// records survive but are left with no assignee.

export const ASSOCIATION_LIST_LIMIT = 50

export const ACKNOWLEDGEMENT_REQUIRED_ERROR =
  "This user still has linked shipment plans or assignments. Review them and confirm before deleting."

export type AssociationKind = "shipmentPlans" | "shipmentAssignments" | "linerBookings"

// created: the user made it (deleted with the user); salesPerson: the plan's
// sales person (cleared); assigned: the liner broker it is assigned to.
export type AssociationRole = "created" | "salesPerson" | "assigned"

export interface AssociatedRecord {
  id: string
  referenceNumber: string | null
  status: string | null
  roles: AssociationRole[]
}

export interface AssociationGroup {
  total: number
  deletedWithUserCount: number
  items: AssociatedRecord[]
}

export interface UserAssociations {
  shipmentPlans: AssociationGroup
  shipmentAssignments: AssociationGroup
  linerBookings: AssociationGroup
  unmappingRequestsRaised: number
  // Requests (raised by anyone) on plans this user created: they cascade with
  // those plans, so they disappear when the user is deleted.
  unmappingRequestsOnCreatedPlans: number
}

// One row per record, with window counts over every match (not just the
// LIMITed page). Postgres returns COUNT as bigint.
export interface AssociationRow {
  id: string
  referenceNumber: string | null
  status: string | null
  isCreator: boolean
  isSalesPerson: boolean
  isAssignee: boolean
  total: bigint | number
  createdTotal: bigint | number
}

export function toAssociationGroup(rows: readonly AssociationRow[]): AssociationGroup {
  if (rows.length === 0) return { total: 0, deletedWithUserCount: 0, items: [] }
  return {
    total: Number(rows[0].total),
    deletedWithUserCount: Number(rows[0].createdTotal),
    items: rows.map((row) => ({
      id: row.id,
      referenceNumber: row.referenceNumber,
      status: row.status,
      roles: [
        ...(row.isCreator ? (["created"] as const) : []),
        ...(row.isSalesPerson ? (["salesPerson"] as const) : []),
        ...(row.isAssignee ? (["assigned"] as const) : []),
      ],
    })),
  }
}

export function hasAssociations(associations: UserAssociations): boolean {
  return (
    associations.shipmentPlans.total > 0 ||
    associations.shipmentAssignments.total > 0 ||
    associations.linerBookings.total > 0 ||
    associations.unmappingRequestsRaised > 0
  )
}

// Unmapping requests keep a required reference to the user who raised them,
// so the database refuses the delete while any exist.
export function getDeleteBlocker(associations: UserAssociations): string | null {
  const count = associations.unmappingRequestsRaised
  if (count === 0) return null
  const noun = count === 1 ? "unmapping request" : "unmapping requests"
  return `This user raised ${count} ${noun}, which must keep their author, so the account cannot be deleted. Deactivate the user instead.`
}

export function describeCascadedUnmappingRequests(associations: UserAssociations): string | null {
  const count = associations.unmappingRequestsOnCreatedPlans
  if (count === 0) return null
  const noun = count === 1 ? "unmapping request" : "unmapping requests"
  return `${count} ${noun} on these plans will also be deleted.`
}

export function validateUserDeletion(associations: UserAssociations, acknowledged: boolean): string | null {
  const blocker = getDeleteBlocker(associations)
  if (blocker) return blocker
  if (hasAssociations(associations) && !acknowledged) return ACKNOWLEDGEMENT_REQUIRED_ERROR
  return null
}

export function buildRecordLink(kind: AssociationKind, id: string): string {
  const encoded = encodeURIComponent(id)
  if (kind === "shipmentPlans") return `/shipment-plans/${encoded}/edit`
  if (kind === "shipmentAssignments") return `/liner-bookings/${encoded}/edit?assignmentId=${encoded}`
  return `/liner-bookings/${encoded}/edit`
}
