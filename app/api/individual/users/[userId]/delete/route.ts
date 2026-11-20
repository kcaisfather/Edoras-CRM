import { ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { individualUserDeleteSchema } from "@/lib/domain/individual/schemas";
import { deleteIndividualAccount } from "@/lib/server/individual-users";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ userId: string }> };

/**
 * "Hesabı sil" (G9 CG4) — yalnız bireysel hesap, yalnız ADMIN. Gövde `{ confirm, acknowledgeSubscription? }`. CRM önce
 * kapsamı (404), silme engelini (409 INDIVIDUAL_NOT_DELETABLE) ve onayı (400) denetler, sonra panelin bireysel sunucusunu
 * çağırır. Etkin AI Koç hakkında 409 INDIVIDUAL_ACTIVE_SUBSCRIPTION (`fields.message` = panelin uyarısı); sunucu
 * kurulmamışsa 503 CONFIG_MISSING; ulaşılamazsa 502 INDIVIDUAL_SERVER_UNREACHABLE.
 */
export const POST = route(async (request: Request, { params }: Ctx) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const userId = requireUuid((await params).userId);
  const input = await parseBody(request, individualUserDeleteSchema);
  return ok(await deleteIndividualAccount(userId, input, staff));
});
