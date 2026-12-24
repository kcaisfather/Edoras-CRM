import { ok, parseBody, requireStaff, route } from "@/lib/api/server";
import { transferRetrySchema } from "@/lib/domain/question-pool/schemas";
import { retryUntransferredQuestions } from "@/lib/server/question-pool";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Panele ulaşamamış soruları yeniden dener (konusu / kazanımı CRM'de sonradan tanımlanan kodlar). Parça parça çalışır:
 * dönen `next` boş olana dek aynı uç `after` ile yeniden çağrılır. Yalnız ADMIN.
 */
export const POST = route(async (request: Request) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const { after } = await parseBody(request, transferRetrySchema);
  return ok(await retryUntransferredQuestions(staff, { after }));
});
