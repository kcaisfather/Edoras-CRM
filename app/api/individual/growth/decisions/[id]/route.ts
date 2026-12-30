import { ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { growthDecisionCloseSchema } from "@/lib/domain/individual/growth-schemas";
import { closeGrowthDecision } from "@/lib/server/individual-growth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Kararı kapat (uygulandı / vazgeçildi) ve sonucunu yaz; kapanmış kararın sonucu da buradan güncellenir. Yalnız ADMIN. */
export const PATCH = route(async (request: Request, { params }: Ctx) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const id = requireUuid((await params).id);
  return ok(await closeGrowthDecision(id, await parseBody(request, growthDecisionCloseSchema), staff));
});
