import { HttpError, ok, requireStaff, route } from "@/lib/api/server";
import { resolveChannelRange } from "@/lib/domain/individual/channel-report";
import { clampDownloadRange } from "@/lib/domain/individual/store-downloads";
import { requestPanelStoreDownloads } from "@/lib/server/individual-panel";

export const dynamic = "force-dynamic";

/** App Store + Google Play indirme sayıları; uzun aralıkta son 62 gün. Yalnız ADMIN. */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const p = new URL(request.url).searchParams;
  const range = resolveChannelRange(p.get("from"), p.get("to"));
  if (!range) throw new HttpError(400, "VALIDATION");
  return ok(await requestPanelStoreDownloads(clampDownloadRange(range)));
});
