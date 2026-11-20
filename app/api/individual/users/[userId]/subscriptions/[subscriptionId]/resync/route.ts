import { assertSameOrigin, ok, requireStaff, requireUuid, route } from "@/lib/api/server";
import { resyncIndividualStoreSubscription } from "@/lib/server/individual-users";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ userId: string; subscriptionId: string }> };

/**
 * "Mağazadan yeniden çek" (G9 CG3): abonelik bu hesabın App Store / Google Play satırı olmalı (değilse 404). Panelin
 * bireysel sunucusu mağazayı okuyup satırı yazar; yanıt `{ result: "applied", status, periodEnd, outcome }` |
 * `{ result: "not_found" }` | `{ result: "unknown_product" }`. Sunucu kurulmamışsa 503 CONFIG_MISSING. Yalnız ADMIN.
 */
export const POST = route(async (request: Request, { params }: Ctx) => {
  assertSameOrigin(request);
  const staff = await requireStaff({ role: "ADMIN" });
  const { userId, subscriptionId } = await params;
  return ok(await resyncIndividualStoreSubscription(requireUuid(userId), requireUuid(subscriptionId), staff));
});
