import { useEffect, useState } from "react"
import { Form, useFetcher } from "react-router"
import { Button } from "~/components/ui/button"
import {
  buildRecordLink,
  describeCascadedUnmappingRequests,
  getDeleteBlocker,
  hasAssociations,
  type AssociationGroup,
  type AssociationKind,
  type AssociationRole,
  type UserAssociations,
} from "~/lib/user-associations"

interface DeleteUserModalProps {
  user: { id: string; name: string; email: string }
  actionError?: string
  onClose: () => void
}

interface AssociationsResponse {
  associations?: UserAssociations
  error?: string
}

const ROLE_LABELS: Record<AssociationRole, string> = {
  created: "Created by user",
  salesPerson: "Sales person",
  assigned: "Assigned to user",
}

const GROUPS: { kind: AssociationKind; title: string; survivorNote: string }[] = [
  { kind: "shipmentPlans", title: "Shipment plans", survivorNote: "will lose their sales person" },
  { kind: "shipmentAssignments", title: "Shipment assignments", survivorNote: "will be left with no assignee" },
  { kind: "linerBookings", title: "Liner bookings", survivorNote: "will be left with no assignee" },
]

function describeConsequences(group: AssociationGroup, survivorNote: string): string {
  const survivors = group.total - group.deletedWithUserCount
  const parts = [
    group.deletedWithUserCount > 0 && `${group.deletedWithUserCount} created by this user will be permanently deleted with them`,
    survivors > 0 && `${survivors} ${survivorNote}`,
  ].filter(Boolean)
  return `${parts.join("; ")}.`
}

function AssociationSection({ kind, title, survivorNote, group }: (typeof GROUPS)[number] & { group: AssociationGroup }) {
  return (
    <section aria-label={title} className="border border-gray-200 rounded-lg">
      <header className="px-4 py-2 bg-gray-50 border-b border-gray-200 rounded-t-lg">
        <h4 className="text-sm font-semibold text-gray-900">
          {title} ({group.total})
        </h4>
        <p className="text-xs text-gray-600 mt-0.5">{describeConsequences(group, survivorNote)}</p>
      </header>
      <ul className="divide-y divide-gray-100 max-h-48 overflow-y-auto">
        {group.items.map((item) => (
          <li key={item.id} className="px-4 py-2 flex flex-wrap items-center gap-2 text-sm">
            <a
              href={buildRecordLink(kind, item.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-blue-600 hover:text-blue-800 hover:underline focus:outline-none focus:ring-2 focus:ring-blue-500 rounded"
            >
              {item.referenceNumber || "No reference"}
            </a>
            {item.status && (
              <span className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">{item.status}</span>
            )}
            {item.roles.map((role) => (
              <span
                key={role}
                className={`px-2 py-0.5 rounded-full text-xs ${role === "created" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}
              >
                {ROLE_LABELS[role]}
              </span>
            ))}
          </li>
        ))}
      </ul>
      {group.total > group.items.length && (
        <p className="px-4 py-2 text-xs text-gray-500 border-t border-gray-100">
          Showing the latest {group.items.length} of {group.total}.
        </p>
      )}
    </section>
  )
}

export function DeleteUserModal({ user, actionError, onClose }: DeleteUserModalProps) {
  const fetcher = useFetcher<AssociationsResponse>()
  const [acknowledged, setAcknowledged] = useState(false)
  const associationsUrl = `/api/admin/user-associations?userId=${encodeURIComponent(user.id)}`

  useEffect(() => {
    fetcher.load(associationsUrl)
    // Load once per user; fetcher identity changes every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [associationsUrl])

  const associations = fetcher.data?.associations
  const isLoading = fetcher.state !== "idle" || (!fetcher.data && !associations)
  const loadError = fetcher.state === "idle" ? fetcher.data?.error : undefined
  const blocker = associations ? getDeleteBlocker(associations) : null
  const needsAcknowledgement = associations ? hasAssociations(associations) : false
  const canDelete = !!associations && !blocker && (!needsAcknowledgement || acknowledged)

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-user-title"
        className="bg-white rounded-lg shadow-xl max-w-2xl w-full mx-4 max-h-[90vh] flex flex-col"
      >
        <div className="bg-gradient-to-r from-red-500 to-red-600 px-6 py-4 rounded-t-lg">
          <h3 id="delete-user-title" className="text-lg font-bold text-white flex items-center">
            <span className="mr-2">⚠️</span>
            Delete User
          </h3>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <p className="text-gray-700">
            You are about to permanently delete <strong>{user.name}</strong> ({user.email}). This cannot be undone.
          </p>

          {isLoading && !loadError && (
            <p role="status" className="text-sm text-gray-600 bg-gray-50 px-3 py-2 rounded animate-pulse">
              Checking linked shipment plans and assignments…
            </p>
          )}

          {loadError && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded text-sm flex items-center justify-between gap-3">
              <span>{loadError}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => fetcher.load(associationsUrl)}>
                Retry
              </Button>
            </div>
          )}

          {associations && !needsAcknowledgement && (
            <p className="text-sm text-green-800 bg-green-50 border border-green-200 px-3 py-2 rounded">
              No shipment plans, assignments or liner bookings are linked to this user.
            </p>
          )}

          {associations && needsAcknowledgement && (
            <>
              <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 px-3 py-2 rounded">
                This user still has linked records. Reassign or handle them first (links open in a new tab).
              </p>
              {GROUPS.filter(({ kind }) => associations[kind].total > 0).map((groupInfo) => (
                <AssociationSection key={groupInfo.kind} {...groupInfo} group={associations[groupInfo.kind]} />
              ))}
              {describeCascadedUnmappingRequests(associations) && (
                <p className="text-sm text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded">
                  {describeCascadedUnmappingRequests(associations)}
                </p>
              )}
            </>
          )}

          {blocker && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded text-sm">
              {blocker}
            </div>
          )}

          {associations && needsAcknowledgement && !blocker && (
            <label className="flex items-start gap-2 text-sm text-gray-800 cursor-pointer">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-red-600"
              />
              <span>I have reviewed these records and want to delete this user anyway.</span>
            </label>
          )}

          {actionError && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded text-sm">
              {actionError}
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">
              Cancel
            </Button>
            <Form method="post" className="flex-1">
              <input type="hidden" name="action" value="deleteUser" />
              <input type="hidden" name="userId" value={user.id} />
              <input type="hidden" name="acknowledgeAssociations" value={acknowledged ? "true" : "false"} />
              <Button type="submit" variant="destructive" className="w-full" disabled={!canDelete}>
                Delete Permanently
              </Button>
            </Form>
          </div>
        </div>
      </div>
    </div>
  )
}
