import assert from "node:assert/strict"
import { test } from "node:test"
import {
  ACKNOWLEDGEMENT_REQUIRED_ERROR,
  buildRecordLink,
  describeCascadedUnmappingRequests,
  getDeleteBlocker,
  hasAssociations,
  toAssociationGroup,
  validateUserDeletion,
  type UserAssociations,
} from "../app/lib/user-associations.ts"

const emptyGroup = { total: 0, deletedWithUserCount: 0, items: [] }
const noAssociations: UserAssociations = {
  shipmentPlans: emptyGroup,
  shipmentAssignments: emptyGroup,
  linerBookings: emptyGroup,
  unmappingRequestsRaised: 0,
  unmappingRequestsOnCreatedPlans: 0,
}

function withPlans(total: number, deletedWithUserCount: number): UserAssociations {
  return {
    ...noAssociations,
    shipmentPlans: {
      total,
      deletedWithUserCount,
      items: [{ id: "p1", referenceNumber: "MUM20260905", status: "Awaiting Booking", roles: ["created"] }],
    },
  }
}

test("toAssociationGroup maps raw rows, merges roles and reads window counts", () => {
  const group = toAssociationGroup([
    {
      id: "p1",
      referenceNumber: "MUM20260905",
      status: "Awaiting Booking",
      isCreator: true,
      isSalesPerson: true,
      isAssignee: false,
      total: 3n,
      createdTotal: 2n,
    },
    {
      id: "p2",
      referenceNumber: null,
      status: null,
      isCreator: false,
      isSalesPerson: false,
      isAssignee: true,
      total: 3n,
      createdTotal: 2n,
    },
  ])

  assert.equal(group.total, 3)
  assert.equal(group.deletedWithUserCount, 2)
  assert.deepEqual(group.items, [
    { id: "p1", referenceNumber: "MUM20260905", status: "Awaiting Booking", roles: ["created", "salesPerson"] },
    { id: "p2", referenceNumber: null, status: null, roles: ["assigned"] },
  ])
})

test("toAssociationGroup returns an empty group when there are no rows", () => {
  assert.deepEqual(toAssociationGroup([]), emptyGroup)
})

test("hasAssociations is false only when nothing at all points to the user", () => {
  assert.equal(hasAssociations(noAssociations), false)
  assert.equal(hasAssociations(withPlans(1, 1)), true)
  assert.equal(hasAssociations({ ...noAssociations, unmappingRequestsRaised: 1 }), true)
  assert.equal(
    hasAssociations({ ...noAssociations, shipmentAssignments: { ...emptyGroup, total: 1 } }),
    true,
  )
})

test("unmapping requests raised by the user block deletion", () => {
  assert.equal(getDeleteBlocker(noAssociations), null)
  assert.match(getDeleteBlocker({ ...noAssociations, unmappingRequestsRaised: 2 }) ?? "", /2 unmapping requests/)
  assert.match(getDeleteBlocker({ ...noAssociations, unmappingRequestsRaised: 1 }) ?? "", /1 unmapping request\b/)
})

test("validateUserDeletion allows a user with nothing linked without acknowledgement", () => {
  assert.equal(validateUserDeletion(noAssociations, false), null)
})

test("validateUserDeletion requires acknowledgement when records are linked", () => {
  assert.equal(validateUserDeletion(withPlans(1, 1), false), ACKNOWLEDGEMENT_REQUIRED_ERROR)
  assert.equal(validateUserDeletion(withPlans(1, 1), true), null)
})

test("validateUserDeletion reports the blocker even when acknowledged", () => {
  const blocked = { ...withPlans(1, 1), unmappingRequestsRaised: 1 }
  assert.equal(validateUserDeletion(blocked, true), getDeleteBlocker(blocked))
})

test("describeCascadedUnmappingRequests explains requests deleted with the user's plans", () => {
  assert.equal(describeCascadedUnmappingRequests(noAssociations), null)
  assert.match(
    describeCascadedUnmappingRequests({ ...withPlans(1, 1), unmappingRequestsOnCreatedPlans: 1 }) ?? "",
    /1 unmapping request on these plans/,
  )
  assert.match(
    describeCascadedUnmappingRequests({ ...withPlans(2, 2), unmappingRequestsOnCreatedPlans: 3 }) ?? "",
    /3 unmapping requests on these plans/,
  )
})

test("buildRecordLink points plans to the plan editor and assignments/bookings to the booking editor", () => {
  assert.equal(buildRecordLink("shipmentPlans", "p1"), "/shipment-plans/p1/edit")
  assert.equal(buildRecordLink("shipmentAssignments", "a1"), "/liner-bookings/a1/edit?assignmentId=a1")
  assert.equal(buildRecordLink("linerBookings", "b1"), "/liner-bookings/b1/edit")
})
