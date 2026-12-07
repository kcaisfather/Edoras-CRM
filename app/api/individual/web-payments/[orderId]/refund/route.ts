import { HttpError, assertSameOrigin, ok, parseBody, requireStaff, route } from "@/lib/api/server";
import { isWellFormedWebOrderId, refundInputSchema } from "@/lib/domain/individual/web-payments";
import { markWebPaymentRefunded } from "@/lib/server/individual";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orderId: string }> };

/**
 * İade işareti (V5 + KI1): iade PayTR panelinden ELLE yapılmış olmalı. Gövde `{ amountKurus, closeAccess, previousKurus }`;
 * tam iadede ya da `closeAccess` ile ödeme `refunded` olur ve öğrencinin AI Koç dönemi HEMEN kapanır (Edoras 420 / 485
 * `individual_refund_web_payment`). Yanıt `{ outcome, accessClosed }` (REFUND_OUTCOMES). Yalnız ADMIN.
 */
export const POST = route(async (request: Request, { params }: Ctx) => {
  assertSameOrigin(request);
  const staff = await requireStaff({ role: "ADMIN" });
  const orderId = (await params).orderId;
  if (!isWellFormedWebOrderId(orderId)) throw new HttpError(404, "NOT_FOUND");
  return ok(await markWebPaymentRefunded(orderId, await parseBody(request, refundInputSchema), staff));
});
