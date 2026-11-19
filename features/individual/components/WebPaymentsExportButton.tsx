"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { webPaymentExportFilename, type WebPaymentFilter } from "@/lib/domain/individual/web-payments";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { individualApi } from "../api";

/**
 * Muhasebe dosyası (OD4): sunucunun ürettiği Excel TR CSV'sini (";" ayraç + UTF-8 BOM, Maliyet dışa aktarmasıyla aynı)
 * ekrandaki ay + durum süzgeciyle indirir. Hata olursa dosya yerine bildirim çıkar.
 */
export function WebPaymentsExportButton({ month, filter, disabled }: { month: string; filter: WebPaymentFilter; disabled?: boolean }) {
  const t = useTranslations("individual.webPayments");
  const errorText = useApiErrorMessage();
  const [pending, setPending] = useState(false);

  const download = async () => {
    setPending(true);
    try {
      const blob = await individualApi.exportWebPayments(month, filter);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${webPaymentExportFilename(month, filter)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t("exported"));
    } catch (err) {
      toast.error(errorText(err, t("exportFailed")));
    } finally {
      setPending(false);
    }
  };

  return (
    <Button size="sm" variant="outline" onClick={() => void download()} disabled={disabled || pending} aria-busy={pending} className="shrink-0">
      {pending ? <Loader2 className="animate-spin" /> : <Download />}
      {pending ? t("exporting") : t("export")}
    </Button>
  );
}
