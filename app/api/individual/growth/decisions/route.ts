import { ok, parseBody, requireStaff, route } from "@/lib/api/server";
import { growthDecisionSchema } from "@/lib/domain/individual/growth-schemas";
import { createGrowthDecision } from "@/lib/server/individual-growth";

export const dynamic = "force-dynamic";

/** Karar yaz (öneriden ya da elle). `fromModel` ise modelin o anki görüşünü sunucu ekler. Yalnız ADMIN. */
export const POST = route(async (request: Request) => {
  const staff = await requireStaff({ role: "ADMIN" });
  return ok(await createGrowthDecision(await parseBody(request, growthDecisionSchema), staff), 201);
});
