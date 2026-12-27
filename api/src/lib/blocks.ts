import { and, eq, or, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { db, type DbOrTx } from "../db/index.js";
import { userBlocks } from "../db/schema.js";

// User blocking (api/ROUTES.md "Safety"). A block in EITHER direction stops new
// contact between two users: chat sends, new threads, job matching, direct
// requests, unlocks, quotes and bookings. Neither side is told who blocked whom.

/** True when a blocked b, or b blocked a. */
export async function blockedEitherWay(a: string, b: string, conn: DbOrTx = db): Promise<boolean> {
  if (a === b) return false;
  const rows = await conn
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerId, a), eq(userBlocks.blockedId, b)),
        and(eq(userBlocks.blockerId, b), eq(userBlocks.blockedId, a)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** WHERE condition: no block in either direction between `column` and `userId`. */
export function notBlocked(column: AnyColumn | SQL, userId: string): SQL {
  return sql`not exists (select 1 from user_blocks ub
    where (ub.blocker_id = ${column} and ub.blocked_id = ${userId})
       or (ub.blocker_id = ${userId} and ub.blocked_id = ${column}))`;
}

/** Block state of a thread for the caller: is it blocked at all, and by a block of theirs? */
export async function blockState(me: string, other: string): Promise<{ blocked: boolean; blockId: string | null }> {
  const [mine] = await db
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(and(eq(userBlocks.blockerId, me), eq(userBlocks.blockedId, other)))
    .limit(1);
  return { blocked: mine ? true : await blockedEitherWay(me, other), blockId: mine?.id ?? null };
}
