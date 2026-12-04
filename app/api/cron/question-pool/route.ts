import { HttpError, ok, parseBody, route } from "@/lib/api/server";
import { checkCronAuth } from "@/lib/server/cron-auth";
import { ingestBatchSchema } from "@/lib/domain/question-pool/schemas";
import { ingestQuestionBatch, listExistingStemsByObjective } from "@/lib/server/question-pool";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Gece yazıcısı (YKS `scripts/nightly-question-pool.ts`). Oturum yok; tek yetki `Authorization: Bearer ${CRON_SECRET}`.
 * İdempotent: aynı gece + kaynak ikinci kez gelirse `alreadyRun: true` döner, hiçbir soru yazılmaz.
 * POST yanıtı yalnız sayılar içerir; soru metni geri dönmez.
 */
function requireCron(request: Request) {
  const auth = checkCronAuth(request.headers.get("authorization"), process.env.CRON_SECRET);
  if (auth === "not-configured") throw new HttpError(503, "CONFIG_MISSING", undefined, "env:CRON_SECRET");
  if (auth === "unauthorized") throw new HttpError(401, "UNAUTHORIZED");
}

export const POST = route(async (request: Request) => {
  requireCron(request);
  return ok(await ingestQuestionBatch(await parseBody(request, ingestBatchSchema)));
});

/**
 * GET `?objective_codes=a,b` (04.12): bu kazanımlardaki mevcut LLM soru kökleri (bekleyen + onaylı, kod başına en çok 20,
 * en çok 20 kod). Üretici ikinci gece aynı fikri tekrar etmesin diye modele verir. Şık ve anahtar dönmez.
 */
export const GET = route(async (request: Request) => {
  requireCron(request);
  const codes = (new URL(request.url).searchParams.get("objective_codes") ?? "").split(",");
  return ok({ items: await listExistingStemsByObjective(codes) });
});
