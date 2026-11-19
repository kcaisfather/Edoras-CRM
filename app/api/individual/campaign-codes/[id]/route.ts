import { ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { campaignCodeStateSchema } from "@/lib/domain/individual/schemas";
import { setCampaignCodeDisabled } from "@/lib/server/individual";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Kampanya kodunu kapat (`{ disabled: true }`) ya da yeniden aç (`{ disabled: false }`). Silme yok. Yalnız ADMIN. */
export const PATCH = route(async (request: Request, { params }: Ctx) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const id = requireUuid((await params).id);
  const { disabled } = await parseBody(request, campaignCodeStateSchema);
  return ok(await setCampaignCodeDisabled(id, disabled, staff));
});
