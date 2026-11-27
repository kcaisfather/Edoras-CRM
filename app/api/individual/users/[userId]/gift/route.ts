import { ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { individualGiftGrantSchema } from "@/lib/domain/individual/schemas";
import { grantIndividualGift } from "@/lib/server/individual-users";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ userId: string }> };

/**
 * "Hediye ver" (440, 27.11) — yalnız ADMIN. Gövde `{ days: 1–365, note: 3–500 }`. Yanıt `{ outcome, periodEnd }`:
 * `started` (yeni hediye) | `extended` (süren hediyeye gün eklendi) | `paid_active` (ücretli paket sürüyor, verilmedi).
 * Kapsam dışı hesap 404; 440 uygulanmamışsa 503 CONFIG_MISSING.
 */
export const POST = route(async (request: Request, { params }: Ctx) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const userId = requireUuid((await params).userId);
  const input = await parseBody(request, individualGiftGrantSchema);
  return ok(await grantIndividualGift(userId, input, staff));
});
