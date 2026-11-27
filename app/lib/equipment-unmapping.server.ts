import type { Prisma } from "@prisma/client"
import { prisma } from "~/lib/prisma.server"
import { findPreviousAssigneeId } from "~/lib/liner-broker.server"
import {
  AWAITING_BOOKING,
  buildAssignmentFromPlan,
  releaseUnmappedEquipment,
  resetAssignmentForRebooking,
} from "~/lib/equipment-unmapping"

type Json = Prisma.InputJsonObject

const REQUEUED_REJECTION_REASON = "Closed automatically: every container was unmapped and the plan went back for booking"

interface LinkedRecord {
  id: string
  data: unknown
  userId: string
  assignBookingId: string | null
}

interface RequeuePlanInput {
  planId: string
  planData: Record<string, unknown>
  equipmentDetails: Record<string, unknown>[]
  linerBooking: LinkedRecord | null
  shipmentAssignment: LinkedRecord | null
  actingUserId: string
}

// Plan whose every container is now unmapped: put it back in Shipment
// Assignments for rebooking, in one transaction.
// - The plan keeps (or gets) a ShipmentAssignment, reset like whole-plan
//   unmapping. Cutting that link is what left MUM20260905 stuck.
// - Every liner booking still linked to it is deleted, like whole-plan
//   unmapping. The assignment flow links bookings via LinerBooking.shipmentPlanId,
//   legacy plans via plan.linerBookingId, so both are covered. Each freed booking
//   number has already been offered for re-linking as its own available booking
//   when its container was unmapped.
// - Containers are released so the booking form can allocate them again.
// No old booking details remain linked, so "View Liner Booking Details"
// (which reads them from the linked record) no longer shows.
export async function requeuePlanAfterFullUnmap(input: RequeuePlanInput): Promise<void> {
  const { planId, planData, equipmentDetails, linerBooking, shipmentAssignment, actingUserId } = input
  const requeuedPlanData = {
    ...planData,
    equipment_details: releaseUnmappedEquipment(equipmentDetails),
    booking_status: AWAITING_BOOKING,
  }

  // A plan linked only through a liner booking (legacy quick approval) has no
  // assignment to keep, so make one for whoever the shipment was assigned to
  const newAssignee = shipmentAssignment
    ? null
    : linerBooking?.assignBookingId ||
      (await findPreviousAssigneeId(planData.reference_number as string | undefined)) ||
      (typeof planData.liner_broker_approval === "string" ? planData.liner_broker_approval : null)

  await prisma.$transaction(async (tx) => {
    let assignmentId = shipmentAssignment?.id ?? null
    if (shipmentAssignment) {
      await tx.shipmentAssignment.update({
        where: { id: shipmentAssignment.id },
        data: { data: resetAssignmentForRebooking(shipmentAssignment.data as Record<string, unknown>) as Json },
      })
    } else {
      const created = await tx.shipmentAssignment.create({
        data: {
          data: buildAssignmentFromPlan(requeuedPlanData) as Json,
          // Same owner as the booking it replaces, so ownership-based access is unchanged
          userId: linerBooking?.userId ?? actingUserId,
          assignBookingId: newAssignee,
        },
      })
      assignmentId = created.id
    }

    // Unlink the plan first, then remove its old bookings
    await tx.shipmentPlan.update({
      where: { id: planId },
      data: {
        data: requeuedPlanData as Json,
        linkedStatus: 1, // linked to its assignment, as after MD approval
        linerBookingId: null,
        shipmentAssignmentId: assignmentId,
      },
    })

    await tx.linerBooking.deleteMany({
      where: {
        OR: [{ shipmentPlanId: planId }, ...(linerBooking ? [{ id: linerBooking.id }] : [])],
      },
    })

    // Any other pending requests are for containers that were just released;
    // approving them later would recycle those containers a second time
    await tx.individualEquipmentUnmappingRequest.updateMany({
      where: { shipmentPlanId: planId, status: "PENDING" },
      data: {
        status: "REJECTED",
        rejectedAt: new Date(),
        rejectedBy: actingUserId,
        rejectionReason: REQUEUED_REJECTION_REASON,
      },
    })
  })
}
