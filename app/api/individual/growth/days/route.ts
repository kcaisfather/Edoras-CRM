import { ok, parseBoundedBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { growthDaysSchema } from "@/lib/domain/individual/growth-schemas";
import { todayIso } from "@/lib/domain/institutions/rules";
import { listGrowthArmDays, saveGrowthDays } from "@/lib/server/individual-growth";

export const dynamic = "force-dynamic";

/** 400 gün ≈ 35 KB; üst sınır bol bırakıldı. */
const MAX_BYTES = 100_000;

/** Bir reklamın girilmiş günleri: `?armId=`. Yalnız ADMIN. */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  return ok(await listGrowthArmDays(requireUuid(new URL(request.url).searchParams.get("armId") ?? "")));
});

/** Bir ya da birçok günün harcama / gösterim / tıklama sayısı; var olan gün üzerine yazılır. Yalnız ADMIN. */
export const PUT = route(async (request: Request) => {
  const staff = await requireStaff({ role: "ADMIN" });
  return ok(await saveGrowthDays(await parseBoundedBody(request, growthDaysSchema(todayIso()), MAX_BYTES), staff));
});
