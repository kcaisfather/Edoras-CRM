import { HttpError, ok, requireStaff, route } from "@/lib/api/server";
import { resolveWebPaymentMonth } from "@/lib/domain/individual/web-payments";
import { getSchoolAiCoachReport } from "@/lib/server/individual";

export const dynamic = "force-dynamic";

/**
 * "Kurum öder" AI Koç (B2C görev 92): seçili İstanbul ayında (`?month=YYYY-MM`, yoksa bu ay) kurum başı sayılan ve
 * faturalanacak öğrenci + tutar. Fatura tutarı taşır → yalnız ADMIN. Panel migration 448 yoksa 503 CONFIG_MISSING.
 */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const month = resolveWebPaymentMonth(new URL(request.url).searchParams.get("month"));
  if (!month) throw new HttpError(400, "VALIDATION");
  return ok(await getSchoolAiCoachReport(month));
});
