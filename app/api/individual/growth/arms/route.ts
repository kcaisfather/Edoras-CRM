import { ok, parseBody, requireStaff, route } from "@/lib/api/server";
import { growthArmSchema } from "@/lib/domain/individual/growth-schemas";
import { createGrowthArm } from "@/lib/server/individual-growth";

export const dynamic = "force-dynamic";

/** Yeni reklam. Aynı etiket varsa 409 GROWTH_TAG_TAKEN. Yalnız ADMIN. */
export const POST = route(async (request: Request) => {
  const staff = await requireStaff({ role: "ADMIN" });
  return ok(await createGrowthArm(await parseBody(request, growthArmSchema), staff), 201);
});
