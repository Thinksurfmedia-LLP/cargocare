// Pure data transforms for approving per-container unmapping requests, kept
// out of the route so they can be unit tested.
//
// Background (plan MUM20260905): approving the unmap of a plan's LAST
// container used to cut the plan off from its ShipmentAssignment, so the plan
// read "Awaiting Booking" but never reappeared in Shipment Assignments. The
// assignment now stays linked and is reset for rebooking instead, the same as
// whole-plan unmapping.

export const AWAITING_BOOKING = "Awaiting Booking"

type JsonRecord = Record<string, unknown>

// Containers flagged `unmapped` are left out of booking allocation in the
// booking form. Once every container is unmapped and the assignment's old
// booking details are cleared, nothing is left for the flag to hide, so drop
// it and the containers become bookable again. unmappedAt / unmappedReason
// stay as history.
export function releaseUnmappedEquipment(equipment: readonly JsonRecord[]): JsonRecord[] {
  return equipment.map(({ unmapped: _unmapped, ...rest }) => rest)
}

// Same reset as whole-plan unmapping approval: back in the queue with none of
// the old booking left on it.
export function resetAssignmentForRebooking(assignmentData: JsonRecord): JsonRecord {
  return {
    ...assignmentData,
    carrier_booking_status: AWAITING_BOOKING,
    unmapping_request: false,
    unmapping_reason: "",
    liner_booking_details: [],
    equipment_details: [],
  }
}

// Partial unmap: drop the unmapped container's booking detail. The plan goes
// back to Awaiting Booking, so the assignment says the same.
export function removeAssignmentBookingDetail(assignmentData: JsonRecord, equipmentIndex: number): JsonRecord {
  const details = Array.isArray(assignmentData.liner_booking_details) ? assignmentData.liner_booking_details : []
  return {
    ...assignmentData,
    carrier_booking_status: AWAITING_BOOKING,
    liner_booking_details: details.filter((_detail, index) => index !== equipmentIndex),
  }
}

// Data for a fresh ShipmentAssignment that puts a plan in the booking queue.
export function buildAssignmentFromPlan(planData: JsonRecord): JsonRecord {
  return {
    carrier_booking_status: AWAITING_BOOKING,
    reference_number: planData.reference_number,
    bussiness_branch: planData.bussiness_branch,
    shipment_type: planData.shipment_type,
    container_movement: planData.container_movement,
    equipment_details: planData.equipment_details,
    package_details: planData.package_details,
  }
}
