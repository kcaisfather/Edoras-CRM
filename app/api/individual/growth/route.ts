import { HttpError, ok, requireStaff, route } from "@/lib/api/server";
import { resolveChannelRange } from "@/lib/domain/individual/channel-report";
import { getGrowthReport } from "@/lib/server/individual-growth";

export const dynamic = "force-dynamic";

/** Büyüme hunisi: aralıkta kaydolanlar hangi adıma ilerledi, kaynak ve hafta başına. `?from=&to=` günlük raporla aynı. Yalnız ADMIN. */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const p = new URL(request.url).searchParams;
  const range = resolveChannelRange(p.get("from"), p.get("to"));
  if (!range) throw new HttpError(400, "VALIDATION");
  return ok(await getGrowthReport(range));
});
