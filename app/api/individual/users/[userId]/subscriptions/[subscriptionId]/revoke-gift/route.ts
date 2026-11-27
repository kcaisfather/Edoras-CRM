import { ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { individualGiftRevokeSchema } from "@/lib/domain/individual/schemas";
import { revokeIndividualGift } from "@/lib/server/individual-users";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ userId: string; subscriptionId: string }> };

/**
 * "Geri al" (440, 27.11) — yalnız ADMIN. Gövde `{ note: 3–500 }`. Satır bu hesabın hediye satırı olmalı (değilse 404);
 * hemen biter. Yanıt `{ outcome: "revoked" | "not_active" }` (zaten bitmişse not_active). 440 yoksa 503 CONFIG_MISSING.
 */
export const POST = route(async (request: Request, { params }: Ctx) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const { userId, subscriptionId } = await params;
  const input = await parseBody(request, individualGiftRevokeSchema);
  return ok(await revokeIndividualGift(requireUuid(userId), requireUuid(subscriptionId), input, staff));
});
