import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Append-only audit entry. Only ids and an action name, no personal data. */
export async function audit(
  ctx: MutationCtx,
  entry: {
    actor: Doc<"auditLogs">["actor"];
    actorId?: Id<"users">;
    action: string;
    entity: Doc<"auditLogs">["entity"];
    entityId: string;
  },
): Promise<void> {
  await ctx.db.insert("auditLogs", { ...entry, at: Date.now() });
}
