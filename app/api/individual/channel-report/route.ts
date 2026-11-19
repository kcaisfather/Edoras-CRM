import { HttpError, ok, requireStaff, route } from "@/lib/api/server";
import { resolveChannelRange } from "@/lib/domain/individual/channel-report";
import { getChannelReport } from "@/lib/server/individual";

export const dynamic = "force-dynamic";

/**
 * Kanal raporu: getiren dağılımı + "Nereden duydun?" dağılımı. `?from=&to=` (YYYY-MM-DD, İstanbul günü, uçlar dahil, en çok
 * 400 gün); verilmezse son 30 gün. Yalnız sayılar (öğrenci adı / telefonu yok). Yalnız ADMIN.
 */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const p = new URL(request.url).searchParams;
  const range = resolveChannelRange(p.get("from"), p.get("to"));
  if (!range) throw new HttpError(400, "VALIDATION");
  return ok(await getChannelReport(range));
});
