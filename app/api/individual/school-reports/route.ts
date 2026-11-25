import { ok, requireStaff, route } from "@/lib/api/server";
import { requestPanelSchoolReports } from "@/lib/server/individual-panel";

export const dynamic = "force-dynamic";

/**
 * Okul raporları (B2C görev 127): Türkiye geneli denemenin kurum/okul grupları, panelin bireysel sunucusundan. Yalnız
 * ADMIN. `?examId` verilmezse en son deneme. Sıralar yayınlanmadıysa 409 INDIVIDUAL_PANEL_ERROR (panel metni).
 */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const examId = new URL(request.url).searchParams.get("examId") ?? undefined;
  return ok(await requestPanelSchoolReports(examId && /^[0-9a-f-]{36}$/i.test(examId) ? examId : undefined));
});
