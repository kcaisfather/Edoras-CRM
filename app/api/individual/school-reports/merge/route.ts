import { ok, parseBody, requireStaff, route } from "@/lib/api/server";
import { schoolMergeInputSchema } from "@/lib/domain/individual/school-reports";
import { requestPanelSchoolMerge } from "@/lib/server/individual-panel";

export const dynamic = "force-dynamic";

/** Okul adı birleştir / geri al (görev 127, OR6). Yalnız ADMIN; birleştireni panel kaydına yazar. */
export const POST = route(async (request: Request) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const input = await parseBody(request, schoolMergeInputSchema);
  return ok(await requestPanelSchoolMerge(input, staff.fullName ?? staff.email));
});
