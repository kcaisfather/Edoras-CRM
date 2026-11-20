import { ok, requireStaff, requireUuid, route } from "@/lib/api/server";
import { getIndividualUserCard, searchIndividualUsers } from "@/lib/server/individual-users";

export const dynamic = "force-dynamic";

/**
 * Bireysel → Kullanıcı ara (G9). Yalnız ADMIN; arama işlem kaydına yazılmaz.
 *   `?q=` — cep telefonu (05…) ya da e-posta, TAM eşleşme; bozuk girdi 400 (Türkçe metin `fields.q`).
 *   `?userId=` — seçim listesinden / yenilemede kart; kapsam yeniden denetlenir.
 * Yanıt `{ result: "card" | "choices" | "not_found" }` (lib/domain/individual/user-lookup.ts). Kapsam dışı hesap da
 * `not_found` döner (okul hesabının varlığı sızmaz).
 */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const params = new URL(request.url).searchParams;
  const userId = params.get("userId");
  if (userId) return ok(await getIndividualUserCard(requireUuid(userId)));
  return ok(await searchIndividualUsers(params.get("q")));
});
