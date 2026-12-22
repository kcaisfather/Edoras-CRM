import { ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { questionEditSchema } from "@/lib/domain/question-pool/schemas";
import { editPendingQuestion } from "@/lib/server/question-pool";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Bekleyen sorunun metnini, şıklarını, cevabını ve açıklamasını düzelt (onaylı soru önce geri alınır). Yalnız ADMIN. */
export const PUT = route(async (request: Request, { params }: Ctx) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const id = requireUuid((await params).id);
  return ok(await editPendingQuestion(id, await parseBody(request, questionEditSchema), staff));
});
