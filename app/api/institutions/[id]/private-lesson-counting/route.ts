import { ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { privateLessonCountingSchema } from "@/lib/domain/institutions/private-lesson-counting";
import { getPrivateLessonCounting, setPrivateLessonCounting } from "@/lib/server/private-lesson-counting";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Kurumun birebir sayım modu — her personel görür. */
export const GET = route(async (_request: Request, { params }: Ctx) => {
  await requireStaff();
  const id = requireUuid((await params).id);
  return ok(await getPrivateLessonCounting(id));
});

/** Modu değiştirir — yalnız ADMIN (modül anahtarıyla aynı karar düzeyi). */
export const PATCH = route(async (request: Request, { params }: Ctx) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const id = requireUuid((await params).id);
  return ok(await setPrivateLessonCounting(id, await parseBody(request, privateLessonCountingSchema), staff));
});
