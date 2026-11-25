import { parseBody, requireStaff, route } from "@/lib/api/server";
import { schoolReportPdfInputSchema } from "@/lib/domain/individual/school-reports";
import { requestPanelSchoolReportPdf } from "@/lib/server/individual-panel";

export const dynamic = "force-dynamic";

/** Bir kurum/okulun raporu PDF (görev 127, OR2). Yalnız ADMIN; okula otomatik gönderim YOK, indirilir. */
export const POST = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const input = await parseBody(request, schoolReportPdfInputSchema);
  const { pdf, fileName } = await requestPanelSchoolReportPdf(input.groupKey, input.examId);
  return new Response(pdf, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
});
