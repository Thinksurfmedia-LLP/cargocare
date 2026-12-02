import assert from "node:assert/strict"
import { test } from "node:test"
import { canApprovePlans, canEditPlan, canViewPlan, planVisibilityConditions, seesAllPlans } from "../app/lib/plan-visibility.ts"

const planner = { id: "manoj", role: { name: "SHIPMENT_PLAN_TEAM" } }
const admin = { id: "admin", role: { name: "ADMIN" } }
const md = { id: "md", role: { name: "MD" } }

test("ADMIN and MD see every plan", () => {
  assert.equal(seesAllPlans(admin), true)
  assert.equal(seesAllPlans(md), true)
  assert.equal(planVisibilityConditions(admin), null)
  assert.equal(planVisibilityConditions(md), null)
  assert.equal(canViewPlan(admin, { userId: "someone", salesPersonId: "else" }), true)
})

test("planners are limited to plans they created or sell", () => {
  assert.equal(seesAllPlans(planner), false)
  assert.deepEqual(planVisibilityConditions(planner), [{ userId: "manoj" }, { salesPersonId: "manoj" }])
})

test("a planner can view a plan they created", () => {
  assert.equal(canViewPlan(planner, { userId: "manoj", salesPersonId: "antony" }), true)
})

test("a planner can view a plan where they are the sales person", () => {
  assert.equal(canViewPlan(planner, { userId: "antony", salesPersonId: "manoj" }), true)
})

test("a planner cannot view a branch colleague's plan", () => {
  assert.equal(canViewPlan(planner, { userId: "antony", salesPersonId: "sujith" }), false)
  assert.equal(canViewPlan(planner, { userId: "antony", salesPersonId: null }), false)
  assert.equal(canViewPlan(planner, { userId: "antony" }), false)
})

test("the creator and the sales person can edit a plan", () => {
  assert.equal(canEditPlan(planner, { userId: "manoj", salesPersonId: "antony" }), true)
  assert.equal(canEditPlan(planner, { userId: "antony", salesPersonId: "manoj" }), true)
})

test("a branch colleague cannot edit a plan; ADMIN and MD can", () => {
  assert.equal(canEditPlan(planner, { userId: "antony", salesPersonId: "sujith" }), false)
  assert.equal(canEditPlan(admin, { userId: "antony", salesPersonId: "sujith" }), true)
  assert.equal(canEditPlan(md, { userId: "antony", salesPersonId: "sujith" }), true)
})

test("only MD and ADMIN can approve plans", () => {
  assert.equal(canApprovePlans(md), true)
  assert.equal(canApprovePlans(admin), true)
  assert.equal(canApprovePlans(planner), false)
  assert.equal(canApprovePlans({ role: { name: "LINER_BOOKING_TEAM" } }), false)
})
