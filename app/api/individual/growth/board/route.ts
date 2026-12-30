import { ok, requireStaff, route } from "@/lib/api/server";
import { getGrowthBoard } from "@/lib/server/individual-growth";

export const dynamic = "force-dynamic";

/** Öneri, reklam tablosu (son 120 gün) ve karar günlüğü. Tablolar kurulmadıysa 503 CONFIG_MISSING. Yalnız ADMIN. */
export const GET = route(async () => {
  await requireStaff({ role: "ADMIN" });
  return ok(await getGrowthBoard());
});
