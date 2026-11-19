import { HttpError, assertSameOrigin, ok, requireStaff, route } from "@/lib/api/server";
import { isWellFormedWebOrderId } from "@/lib/domain/individual/web-payments";
import { markWebPaymentRefunded } from "@/lib/server/individual";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderId: string }> };

/**
 * "İade edildi olarak işaretle" (V5): iade PayTR panelinden ELLE yapılmış olmalı; bu işaret ödemeyi `refunded` yapar ve
 * öğrencinin AI Koç dönemini HEMEN kapatır (Edoras 420 `individual_refund_web_payment`). Yanıt `{ outcome, accessClosed }`
 * (refunded / already_refunded / not_paid / unknown_order). Yalnız ADMIN.
 */
export const POST = route(async (request: Request, { params }: Ctx) => {
  assertSameOrigin(request);
  const staff = await requireStaff({ role: "ADMIN" });
  const orderId = (await params).orderId;
  if (!isWellFormedWebOrderId(orderId)) throw new HttpError(404, "NOT_FOUND");
  return ok(await markWebPaymentRefunded(orderId, staff));
});
