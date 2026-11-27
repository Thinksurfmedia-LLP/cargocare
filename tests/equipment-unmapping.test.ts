import assert from "node:assert/strict"
import { test } from "node:test"
import {
  AWAITING_BOOKING,
  buildAssignmentFromPlan,
  releaseUnmappedEquipment,
  removeAssignmentBookingDetail,
  resetAssignmentForRebooking,
} from "../app/lib/equipment-unmapping.ts"

test("releaseUnmappedEquipment drops the unmapped flag so containers can be booked again, keeping the audit trail", () => {
  const equipment = [
    { trackingNumber: "MUM20260905-40HC-001", unmapped: true, unmappedAt: "2026-11-16T11:10:06Z", unmappedReason: "WRONG BOOKING NUMBER" },
    { trackingNumber: "MUM20260905-40HC-002" },
  ]

  const released = releaseUnmappedEquipment(equipment)

  assert.deepEqual(released, [
    { trackingNumber: "MUM20260905-40HC-001", unmappedAt: "2026-11-16T11:10:06Z", unmappedReason: "WRONG BOOKING NUMBER" },
    { trackingNumber: "MUM20260905-40HC-002" },
  ])
  assert.equal(equipment[0].unmapped, true, "input is not mutated")
})

test("resetAssignmentForRebooking puts the assignment back in the booking queue with no stale booking details", () => {
  const assignment = {
    reference_number: "MUM20260905",
    carrier_booking_status: "Partial Unmapping Requested",
    unmapping_request: true,
    unmapping_reason: "WRONG BOOKING NUMBER",
    liner_booking_details: [{ liner_booking_number: "EID0199789" }],
    equipment_details: [{ trackingNumber: "MUM20260905-40HC-001" }],
  }

  assert.deepEqual(resetAssignmentForRebooking(assignment), {
    reference_number: "MUM20260905",
    carrier_booking_status: AWAITING_BOOKING,
    unmapping_request: false,
    unmapping_reason: "",
    liner_booking_details: [],
    equipment_details: [],
  })
  assert.equal(assignment.liner_booking_details.length, 1, "input is not mutated")
})

test("removeAssignmentBookingDetail drops only the unmapped container's detail and sets Awaiting Booking", () => {
  const assignment = {
    carrier_booking_status: "Partial Unmapping Requested",
    liner_booking_details: [{ liner_booking_number: "A" }, { liner_booking_number: "B" }],
  }

  assert.deepEqual(removeAssignmentBookingDetail(assignment, 0), {
    carrier_booking_status: AWAITING_BOOKING,
    liner_booking_details: [{ liner_booking_number: "B" }],
  })
})

test("removeAssignmentBookingDetail copes with missing details", () => {
  assert.deepEqual(removeAssignmentBookingDetail({ carrier_booking_status: "Booked" }, 0), {
    carrier_booking_status: AWAITING_BOOKING,
    liner_booking_details: [],
  })
})

test("buildAssignmentFromPlan copies what the booking team needs from the plan", () => {
  const plan = {
    reference_number: "MUM20260905",
    bussiness_branch: "Mumbai",
    shipment_type: "Export",
    booking_status: "Awaiting Booking",
    container_movement: { customer: "ACME" },
    equipment_details: [{ trackingNumber: "MUM20260905-40HC-001" }],
    package_details: [{ shipper: "ACME" }],
    price_history: [{ field: "selling_price" }],
  }

  assert.deepEqual(buildAssignmentFromPlan(plan), {
    carrier_booking_status: AWAITING_BOOKING,
    reference_number: "MUM20260905",
    bussiness_branch: "Mumbai",
    shipment_type: "Export",
    container_movement: { customer: "ACME" },
    equipment_details: [{ trackingNumber: "MUM20260905-40HC-001" }],
    package_details: [{ shipper: "ACME" }],
  })
})
