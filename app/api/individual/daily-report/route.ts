import { HttpError, ok, requireStaff, route } from "@/lib/api/server";
import { resolveChannelRange } from "@/lib/domain/individual/channel-report";
import { getDailyReport } from "@/lib/server/individual-daily";

export const dynamic = "force-dynamic";

/** Günlük rapor: gün gün bireysel sayılar. `?from=&to=` kanal raporuyla aynı kural (varsayılan son 30 gün). Yalnız ADMIN. */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const p = new URL(request.url).searchParams;
  const range = resolveChannelRange(p.get("from"), p.get("to"));
  if (!range) throw new HttpError(400, "VALIDATION");
  return ok(await getDailyReport(range));
});
