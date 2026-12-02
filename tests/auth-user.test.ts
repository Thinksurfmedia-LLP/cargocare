import assert from "node:assert/strict"
import { test } from "node:test"
import { sessionUserId, toAuthUser } from "../app/lib/auth-user.ts"
import { BRANCH_NOT_ALLOWED_ERROR, checkBranchAllowed } from "../app/lib/business-branch-rules.ts"

const dbPlanner = {
  id: "u1",
  email: "planner@example.com",
  name: "Planner",
  isActive: true,
  passwordHash: "secret",
  role: { id: "r1", name: "SHIPMENT_PLAN_TEAM" },
  businessBranch: { id: "b1", name: "Tuticorin", code: "TUT", createdAt: new Date() },
}

test("toAuthUser keeps the business branch", () => {
  assert.deepEqual(toAuthUser(dbPlanner)?.businessBranch, { id: "b1", name: "Tuticorin", code: "TUT" })
})

test("toAuthUser does not leak other columns", () => {
  assert.equal("passwordHash" in (toAuthUser(dbPlanner) as object), false)
})

test("a planner built by toAuthUser may save for their own branch", () => {
  const user = toAuthUser(dbPlanner)!
  assert.equal(checkBranchAllowed(user, "Tuticorin"), null)
  assert.equal(checkBranchAllowed(user, "Mumbai"), BRANCH_NOT_ALLOWED_ERROR)
})

test("toAuthUser maps a missing branch to null", () => {
  assert.equal(toAuthUser({ ...dbPlanner, businessBranch: null })?.businessBranch, null)
})

test("toAuthUser rejects missing and deactivated users", () => {
  assert.equal(toAuthUser(null), null)
  assert.equal(toAuthUser({ ...dbPlanner, isActive: false }), null)
})

test("sessionUserId reads the user snapshot, then the legacy userId", () => {
  assert.equal(sessionUserId({ id: "u1" }, "u2"), "u1")
  assert.equal(sessionUserId(undefined, "u2"), "u2")
  assert.equal(sessionUserId({ name: "no id" }, undefined), null)
  assert.equal(sessionUserId(undefined, undefined), null)
})
