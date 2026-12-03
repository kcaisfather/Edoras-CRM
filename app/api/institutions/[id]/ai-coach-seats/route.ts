import { ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { schoolAiCoachSeatLimitSchema } from "@/lib/domain/individual/school-ai-coach";
import { getSchoolAiCoachSeats, setSchoolAiCoachSeatLimit } from "@/lib/server/panel-modules";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** "Kurum öder" AI Koç koltukları (Edoras 465) — her personel görür. Gövde: { limit, used } ya da null (465 yok). */
export const GET = route(async (_request: Request, { params }: Ctx) => {
  await requireStaff();
  const id = requireUuid((await params).id);
  return ok(await getSchoolAiCoachSeats(id));
});

/** Koltuk sayısını yaz — yalnız ADMIN (ücret taahhüdü, sözleşmeyle). */
export const PUT = route(async (request: Request, { params }: Ctx) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const id = requireUuid((await params).id);
  return ok(await setSchoolAiCoachSeatLimit(id, await parseBody(request, schoolAiCoachSeatLimitSchema), staff));
});
