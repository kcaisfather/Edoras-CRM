import { HttpError, ok, requireStaff, route } from "@/lib/api/server";
import { resolveWebPaymentMonth } from "@/lib/domain/individual/web-payments";
import { requestPanelAiCost } from "@/lib/server/individual-panel";

export const dynamic = "force-dynamic";

/**
 * Yapay zekâ maliyeti (B2C görev 96): seçili İstanbul ayının kişi başı Soru Çözücü maliyeti, panelin bireysel
 * sunucusundan. `?month=YYYY-MM` (yoksa bu ay). Kişi adı taşır → yalnız ADMIN. Panel 431 yoksa 503 CONFIG_MISSING.
 */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const month = resolveWebPaymentMonth(new URL(request.url).searchParams.get("month"));
  if (!month) throw new HttpError(400, "VALIDATION");
  return ok(await requestPanelAiCost(month));
});
