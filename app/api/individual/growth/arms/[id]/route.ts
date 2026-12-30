import { ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { growthArmSchema } from "@/lib/domain/individual/growth-schemas";
import { updateGrowthArm } from "@/lib/server/individual-growth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Reklamı düzenle ya da kapat (`active: false`). Silme yok. Yalnız ADMIN. */
export const PATCH = route(async (request: Request, { params }: Ctx) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const id = requireUuid((await params).id);
  return ok(await updateGrowthArm(id, await parseBody(request, growthArmSchema), staff));
});
