import { HttpError, ok, requireStaff, route } from "@/lib/api/server";
import { resolveWebPaymentMonth } from "@/lib/domain/individual/web-payments";
import { listWebPayments } from "@/lib/server/individual";

export const dynamic = "force-dynamic";

/**
 * AI Koç web ödemeleri (`?month=YYYY-MM`, ödenme anının İstanbul ayı; yoksa bu ay): ödenmiş + iade satırları, en yeni üstte,
 * durum sayılarıyla. Ödeyenin kişisel verisini taşır → yalnız ADMIN. Panel migration 420 yoksa 503 CONFIG_MISSING.
 */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const month = resolveWebPaymentMonth(new URL(request.url).searchParams.get("month"));
  if (!month) throw new HttpError(400, "VALIDATION");
  return ok(await listWebPayments(month));
});
