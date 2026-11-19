import { HttpError, requireStaff, route } from "@/lib/api/server";
import { todayIso } from "@/lib/domain/institutions/rules";
import { isWebPaymentFilter, resolveWebPaymentMonth } from "@/lib/domain/individual/web-payments";
import { buildWebPaymentExport } from "@/lib/server/individual";
import { toCsv } from "@/lib/utils/csv";

export const dynamic = "force-dynamic";

/**
 * Muhasebe dosyası (OD4 — e-arşiv faturasını muhasebeci keser): `?month=YYYY-MM&state=all|granted|needs_refund|refunded`,
 * bir ödeme bir satır, Excel TR için ";" ayraç + UTF-8 BOM (Maliyet dışa aktarmasıyla aynı). Yalnız ADMIN.
 */
export const GET = route(async (request: Request) => {
  await requireStaff({ role: "ADMIN" });
  const params = new URL(request.url).searchParams;
  const month = resolveWebPaymentMonth(params.get("month"));
  const state = params.get("state") ?? "all";
  if (!month || !isWebPaymentFilter(state)) throw new HttpError(400, "VALIDATION");
  const file = await buildWebPaymentExport(month, state);
  return new Response("﻿" + toCsv(file.header, file.rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.filename}-${todayIso()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
