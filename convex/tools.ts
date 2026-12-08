import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { assertOwner, requireUser } from "./lib/auth";
import { BLOCKING_STATUSES, LIMITS } from "./lib/domain";
import { fail } from "./lib/errors";
import { categoryValidator, conditionValidator } from "./schema";

/**
 * Signed-in projection of a tool: owner first name + approximate region,
 * never email, phone, exact address or pickup instructions. Visitors get an
 * even smaller shape from `publicList` (name + category only).
 */
export type PublicTool = {
  _id: Id<"tools">;
  title: string;
  description: string;
  category: Doc<"tools">["category"];
  condition: Doc<"tools">["condition"] | null;
  imageUrl: string | null;
  status: Doc<"tools">["status"];
  maxLoanDays: number;
  region: string;
  owner: { displayName: string; trustedLender: boolean };
  isMine: boolean;
};

async function toPublic(ctx: QueryCtx, tool: Doc<"tools">, viewerId: Id<"users"> | null): Promise<PublicTool> {
  const owner = await ctx.db.get(tool.ownerId);
  return {
    _id: tool._id,
    title: tool.title,
    description: tool.description,
    category: tool.category,
    condition: tool.condition ?? null,
    imageUrl: tool.imageUrl ?? null,
    status: tool.status,
    maxLoanDays: tool.maxLoanDays,
    region: tool.region,
    owner: { displayName: owner?.displayName ?? "Neighbour", trustedLender: owner?.trustedLender ?? false },
    isMine: viewerId !== null && tool.ownerId === viewerId,
  };
}

const visible = (t: Doc<"tools">) => !t.suspended && t.removedAt === undefined;

async function findVisible(
  ctx: QueryCtx,
  search: string | undefined,
  category: Doc<"tools">["category"] | undefined,
): Promise<Doc<"tools">[]> {
  const term = search?.trim().slice(0, 80);
  let tools: Doc<"tools">[];
  if (term) {
    tools = await ctx.db
      .query("tools")
      .withSearchIndex("search_title", (q) => {
        const base = q.search("title", term).eq("suspended", false);
        return category ? base.eq("category", category) : base;
      })
      .take(50);
  } else {
    tools = await ctx.db
      .query("tools")
      .withIndex("by_suspended_category", (q) =>
        category ? q.eq("suspended", false).eq("category", category) : q.eq("suspended", false),
      )
      .order("desc")
      .take(100);
  }
  return tools.filter(visible);
}

const filterArgs = { search: v.optional(v.string()), category: v.optional(categoryValidator) };

/**
 * Public page for visitors: name and category ONLY (brief: "no owner
 * details"). Owner, region, status and description never leave the server.
 */
export const publicList = query({
  args: filterArgs,
  handler: async (ctx, { search, category }) => {
    const tools = await findVisible(ctx, search, category);
    return tools.map((t) => ({ _id: t._id, name: t.title, category: t.category }));
  },
});

/** Signed-in catalogue with availability, owner first name and area. */
export const catalog = query({
  args: filterArgs,
  handler: async (ctx, { search, category }) => {
    const viewer = await requireUser(ctx);
    const tools = await findVisible(ctx, search, category);
    return await Promise.all(tools.map((t) => toPublic(ctx, t, viewer._id)));
  },
});

export const get = query({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const viewer = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || !visible(tool)) return null;
    return await toPublic(ctx, tool, viewer._id);
  },
});

/** The caller's own tools, including private fields (they are the owner). */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .collect();
    return tools.filter((t) => t.removedAt === undefined);
  },
});

const toolInput = {
  title: v.string(),
  description: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  imageUrl: v.optional(v.string()),
  maxLoanDays: v.number(),
  pickupInstructions: v.string(),
  region: v.string(),
};

type ToolInput = {
  title: string;
  description: string;
  imageUrl?: string;
  maxLoanDays: number;
  pickupInstructions: string;
  region: string;
};

function clean<T extends ToolInput>(input: T): T {
  const title = input.title.trim();
  const description = input.description.trim();
  const pickupInstructions = input.pickupInstructions.trim();
  const region = input.region.trim();
  const imageUrl = input.imageUrl?.trim() || undefined;

  if (title.length < 2 || title.length > LIMITS.titleMax) fail("INVALID_ARGUMENT", "Title must be 2–80 characters.");
  if (description.length > LIMITS.descriptionMax) fail("INVALID_ARGUMENT", "Description is too long.");
  if (!pickupInstructions || pickupInstructions.length > LIMITS.pickupMax)
    fail("INVALID_ARGUMENT", "Add pickup instructions (up to 500 characters).");
  if (!region || region.length > LIMITS.regionMax) fail("INVALID_ARGUMENT", "Add an approximate area (block or neighbourhood).");
  if (!Number.isInteger(input.maxLoanDays) || input.maxLoanDays < 1 || input.maxLoanDays > LIMITS.maxLoanDaysMax)
    fail("INVALID_ARGUMENT", "Maximum loan period must be 1–60 days.");
  if (imageUrl) {
    let url: URL | null = null;
    try {
      url = new URL(imageUrl);
    } catch {
      url = null;
    }
    if (!url || url.protocol !== "https:") fail("INVALID_ARGUMENT", "The photo must be an https URL.");
  }
  return { ...input, title, description, pickupInstructions, region, imageUrl };
}

export const create = mutation({
  args: toolInput,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const data = clean(args);
    const id = await ctx.db.insert("tools", {
      ...data,
      ownerId: user._id,
      status: "available",
      suspended: false,
      createdAt: Date.now(),
    });
    await audit(ctx, { actor: "user", actorId: user._id, action: "tool.created", entity: "tool", entityId: id });
    return id;
  },
});

async function loadOwnedTool(ctx: Parameters<typeof requireUser>[0], toolId: Id<"tools">) {
  const user = await requireUser(ctx);
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.removedAt !== undefined) fail("NOT_FOUND");
  assertOwner(user, tool);
  return { user, tool };
}

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolInput },
  handler: async (ctx, { toolId, ...rest }) => {
    const { user } = await loadOwnedTool(ctx, toolId);
    await ctx.db.patch(toolId, clean(rest));
    await audit(ctx, { actor: "user", actorId: user._id, action: "tool.updated", entity: "tool", entityId: toolId });
  },
});

/** Owner may pause a tool (unavailable) or reopen it, unless it is out on loan. */
export const setAvailability = mutation({
  args: { toolId: v.id("tools"), available: v.boolean() },
  handler: async (ctx, { toolId, available }) => {
    const { user, tool } = await loadOwnedTool(ctx, toolId);
    if (tool.status === "borrowed") fail("CONFLICT", "The tool is currently out on loan.");
    await ctx.db.patch(toolId, { status: available ? "available" : "unavailable" });
    await audit(ctx, {
      actor: "user",
      actorId: user._id,
      action: available ? "tool.available" : "tool.unavailable",
      entity: "tool",
      entityId: toolId,
    });
  },
});

async function hasBlockingLoan(ctx: QueryCtx, toolId: Id<"tools">): Promise<boolean> {
  for (const status of BLOCKING_STATUSES) {
    const loan = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", status))
      .first();
    if (loan) return true;
  }
  return false;
}

/** Soft delete keeps loan history intact. Pending requests are cancelled. */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const { user } = await loadOwnedTool(ctx, toolId);
    if (await hasBlockingLoan(ctx, toolId))
      fail("CONFLICT", "This tool has an approved or ongoing loan.");
    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
      .collect();
    for (const loan of pending) await ctx.db.patch(loan._id, { status: "cancelled", updatedAt: Date.now() });
    await ctx.db.patch(toolId, { removedAt: Date.now(), status: "unavailable" });
    await audit(ctx, { actor: "user", actorId: user._id, action: "tool.removed", entity: "tool", entityId: toolId });
  },
});

/** Any signed-in neighbour can report an inappropriate listing. */
export const report = mutation({
  args: { toolId: v.id("tools"), reason: v.string() },
  handler: async (ctx, { toolId, reason }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) fail("NOT_FOUND");
    if (tool.ownerId === user._id) fail("INVALID_ARGUMENT", "You can't report your own listing.");
    const text = reason.trim();
    if (text.length < 5 || text.length > LIMITS.reasonMax) fail("INVALID_ARGUMENT", "Describe the reason (5–500 characters).");
    const id = await ctx.db.insert("reports", {
      kind: "listing",
      toolId,
      reporterId: user._id,
      reason: text,
      status: "open",
      createdAt: Date.now(),
    });
    await audit(ctx, { actor: "user", actorId: user._id, action: "report.created", entity: "report", entityId: id });
  },
});
