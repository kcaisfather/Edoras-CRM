import { HttpError, ok, requireStaff, route } from "@/lib/api/server";
import { isIsoDate } from "@/lib/domain/institutions/rules";
import { listDailySignups } from "@/lib/server/individual-daily";

export const dynamic = "force-dynamic";

/** O gün kayıt olan bireysel öğrenciler (ad, il, sınıf; telefon / e-posta yok). Yalnız ADMIN. */
export const GET = route(async (_request: Request, ctx: { params: Promise<{ day: string }> }) => {
  await requireStaff({ role: "ADMIN" });
  const { day } = await ctx.params;
  if (!isIsoDate(day)) throw new HttpError(400, "VALIDATION");
  return ok(await listDailySignups(day));
});
