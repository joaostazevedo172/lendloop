import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Shared validators. Exported so functions and the UI derive their types
 * from one place instead of duplicating string unions.
 */
export const roleValidator = v.union(v.literal("user"), v.literal("admin"));

/**
 * Stored role. `member`/`moderator` are pre-rename values kept only so the
 * migration (users:migrateRoles) can run; code always normalises with
 * normalizeRole() and only ever writes `user`/`admin`.
 */
export const storedRoleValidator = v.union(roleValidator, v.literal("member"), v.literal("moderator"));

export const conditionValidator = v.union(
  v.literal("new"),
  v.literal("good"),
  v.literal("fair"),
  v.literal("worn"),
);

export const categoryValidator = v.union(
  v.literal("power_tools"),
  v.literal("gardening"),
  v.literal("hand_tools"),
  v.literal("ladders"),
  v.literal("cleaning"),
  v.literal("other"),
);

export const toolStatusValidator = v.union(
  v.literal("available"),
  v.literal("borrowed"),
  v.literal("unavailable"),
);

export const loanStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("rejected"),
  v.literal("picked_up"),
  v.literal("returned"),
  v.literal("cancelled"),
);

export const automationKindValidator = v.union(
  v.literal("notification_sent"),
  v.literal("notification_failed"),
  v.literal("reminder_sent"),
  v.literal("reminder_failed"),
  v.literal("marked_overdue"),
);

export default defineSchema({
  /**
   * Mirror of Clerk users. `email` is private: it is only ever read by
   * internal functions that build a notification for that same user.
   * `role` (user | admin) is written only by the signed Clerk webhook (from
   * publicMetadata.role) or by an internal CLI mutation — never by a client.
   */
  users: defineTable({
    clerkId: v.string(),
    displayName: v.string(), // first name / nickname only
    email: v.optional(v.string()),
    role: storedRoleValidator,
    trustedLender: v.boolean(),
    updatedAt: v.number(),
  }).index("by_clerkId", ["clerkId"]),

  tools: defineTable({
    ownerId: v.id("users"),
    title: v.string(),
    description: v.string(),
    category: categoryValidator,
    condition: v.optional(conditionValidator), // optional only for listings created before it existed
    imageUrl: v.optional(v.string()),
    maxLoanDays: v.number(),
    /** Exact address / handover notes. Never returned by catalogue queries. */
    pickupInstructions: v.string(),
    region: v.string(),
    status: toolStatusValidator,
    /** Moderation is orthogonal to availability. Suspended tools are hidden. */
    suspended: v.boolean(),
    suspendedReason: v.optional(v.string()),
    removedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_suspended_category", ["suspended", "category"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["category", "suspended"],
    }),

  loans: defineTable({
    toolId: v.id("tools"),
    /** Denormalised so ownership checks and the "incoming" list need one index. */
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(), // YYYY-MM-DD
    endDate: v.string(), // YYYY-MM-DD
    status: loanStatusValidator,
    message: v.optional(v.string()),
    overdueAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status_endDate", ["status", "endDate"]),

  /** Reports on listings and disputes on loans, resolved by admins. */
  reports: defineTable({
    kind: v.union(v.literal("listing"), v.literal("dispute")),
    toolId: v.id("tools"),
    loanId: v.optional(v.id("loans")),
    reporterId: v.id("users"),
    reason: v.string(),
    status: v.union(v.literal("open"), v.literal("resolved")),
    resolution: v.optional(v.string()),
    resolvedBy: v.optional(v.id("users")),
    createdAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_tool", ["toolId"]),

  /** Append-only audit trail. Stores ids and actions, never personal data. */
  auditLogs: defineTable({
    actorId: v.optional(v.id("users")),
    actor: v.union(v.literal("user"), v.literal("system"), v.literal("n8n"), v.literal("clerk")),
    action: v.string(),
    entity: v.union(v.literal("tool"), v.literal("loan"), v.literal("user"), v.literal("report")),
    entityId: v.string(),
    at: v.number(),
  }).index("by_at", ["at"]),

  /** Idempotency for n8n write-backs: one reminder per loan per day. */
  reminders: defineTable({
    loanId: v.id("loans"),
    dateKey: v.string(),
    idempotencyKey: v.string(), // `${loanId}:${dateKey}`
    status: v.union(v.literal("sent"), v.literal("failed")),
    at: v.number(),
  }).index("by_key", ["idempotencyKey"]),

  /** What the automation did for each loan; surfaced in the UI. */
  automationEvents: defineTable({
    loanId: v.id("loans"),
    kind: automationKindValidator,
    event: v.optional(v.string()),
    at: v.number(),
  }).index("by_loan", ["loanId"]),

  /**
   * Signatures of inbound webhooks already processed. Together with the
   * 5-minute timestamp window this rejects an exact replay inside the window.
   */
  webhookReceipts: defineTable({
    signature: v.string(),
    at: v.number(),
  })
    .index("by_signature", ["signature"])
    .index("by_at", ["at"]),
});
