// Which shipment plans a user may see. Pure so the rule can be unit tested and
// shared by the plans list and the plan page.
//
// ADMIN and MD see every plan. Everyone else sees only the plans they created
// or where they are the sales person - never plans that are merely in their
// business branch.

interface PlanViewer {
  id: string
  role: { name: string }
}

interface ViewablePlan {
  userId: string
  salesPersonId?: string | null
}

export function seesAllPlans(user: PlanViewer): boolean {
  return user.role.name === "ADMIN" || user.role.name === "MD"
}

// Prisma `OR` conditions limiting a plan query to what the user may see, or
// null when the user may see every plan.
export function planVisibilityConditions(user: PlanViewer): Array<Record<string, string>> | null {
  if (seesAllPlans(user)) return null
  return [{ userId: user.id }, { salesPersonId: user.id }]
}

export function canViewPlan(user: PlanViewer, plan: ViewablePlan): boolean {
  if (seesAllPlans(user)) return true
  return plan.userId === user.id || (plan.salesPersonId ?? null) === user.id
}

// Only MD and ADMIN may approve or reject a plan. Enforced on the server: the
// screen hiding the MD Approval section from others is not enough on its own.
export function canApprovePlans(user: { role: { name: string } }): boolean {
  return user.role.name === "MD" || user.role.name === "ADMIN"
}

// Saving changes follows the same rule as viewing: the creator and the sales
// person may edit, as may ADMIN and MD. Role-specific actions (e.g. deleting)
// keep their own extra checks.
export function canEditPlan(user: PlanViewer, plan: ViewablePlan): boolean {
  return canViewPlan(user, plan)
}
