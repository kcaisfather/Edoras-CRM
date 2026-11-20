import { HttpError, ok, requireStaff, route } from "@/lib/api/server";
import { parseStoreSubscriptionQuery } from "@/lib/domain/individual/store-subscriptions";
import { listStoreSubscriptions } from "@/lib/server/individual";

export const dynamic = "force-dynamic";

/**
 * AI Koç mağaza abonelikleri (Apple / Google), SALT OKUMA (MS8): `?group=live|unbound|refunded|expired|all` (varsayılan
 * live) `&platform=all|ios|android` `&sandbox=0|1` (deneme ortamı satırları, varsayılan 0) `&page=0…`. Bir sayfa + grup
 * sayıları, son güncellenen üstte. Öğrenci adı taşır → yalnız ADMIN (Web ödemeleri sayfasıyla aynı). Panel migration 421
 * yoksa 503 CONFIG_MISSING.
 */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const query = parseStoreSubscriptionQuery(new URL(request.url).searchParams);
  if (!query) throw new HttpError(400, "VALIDATION");
  return ok(await listStoreSubscriptions(query));
});
