import { ok, parseBody, requireStaff, route } from "@/lib/api/server";
import { todayIso } from "@/lib/domain/institutions/rules";
import { campaignCodeCreateSchema } from "@/lib/domain/individual/schemas";
import { createCampaignCode, listCampaignCodes } from "@/lib/server/individual";

export const dynamic = "force-dynamic";

/** Bireysel kampanya kodları (en yeni üstte) + kod başına kayıt sayısı. Yalnız ADMIN. */
export const GET = route(async () => {
  await requireStaff({ role: "ADMIN" });
  return ok(await listCampaignCodes());
});

/** Yeni kampanya kodu (Edoras `campaign_codes`, migration 418). Aynı kod varsa 409 CAMPAIGN_CODE_TAKEN. Yalnız ADMIN. */
export const POST = route(async (request: Request) => {
  const staff = await requireStaff({ role: "ADMIN" });
  return ok(await createCampaignCode(await parseBody(request, campaignCodeCreateSchema(todayIso())), staff), 201);
});
