import { HttpError, ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { userLookupSearchSchema } from "@/lib/domain/individual/schemas";
import { getIndividualUserCard, searchIndividualUsers } from "@/lib/server/individual-users";

export const dynamic = "force-dynamic";

/**
 * Bireysel → Kullanıcı ara (G9). Yalnız ADMIN; arama işlem kaydına yazılmaz.
 *   POST `{ q }` — cep telefonu (05…) ya da e-posta, TAM eşleşme (e-posta harf duyarsız); bozuk girdi 400 (Türkçe metin
 *   `fields.q`). Arama değeri GÖVDEDE (L11, grill HK14 20.11): adres satırına / erişim günlüğüne kişisel veri düşmez.
 *   GET `?userId=` — seçim listesinden / yenilemede kart; kapsam yeniden denetlenir. GET ile arama (`?q=`) KABUL EDİLMEZ.
 * Yanıt `{ result: "card" | "choices" | "not_found" }` (lib/domain/individual/user-lookup.ts). Kapsam dışı hesap da
 * `not_found` döner (okul hesabının varlığı sızmaz).
 */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const userId = new URL(request.url).searchParams.get("userId");
  if (!userId) throw new HttpError(400, "VALIDATION");
  return ok(await getIndividualUserCard(requireUuid(userId)));
});

export const POST = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const { q } = await parseBody(request, userLookupSearchSchema);
  return ok(await searchIndividualUsers(q));
});
