"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, Info, ListOrdered } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/query-error-state";
import { usePermissions } from "@/features/auth";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import {
  PRIVATE_LESSON_COUNT_MODES,
  type PrivateLessonCountMode,
} from "@/lib/domain/institutions/private-lesson-counting";
import type { InstitutionDetail } from "@/lib/domain/institutions/types";
import { useSetPrivateLessonCounting } from "../mutations";
import { useInstitutionPrivateLessonCounting } from "../queries";
import { formatDateTime } from "../format";
import { SectionCard } from "./detail-cards";

/**
 * Edoras birebir sayım modu — "2 ders saatini kapsayan birebir kaç ders sayılır?". Edoras panelindeki kurum ayarıyla
 * AYNI satırı yazar (kurum yöneticisi de değiştirebilir; son yazan geçerli). Mod yalnız hak sayımını değiştirir, geçmiş
 * dersler de yeni kurala göre yeniden sayılır → değişiklik onay penceresinden geçer. Yalnız ADMIN değiştirir.
 */
export function PrivateLessonCountingCard({ institution }: { institution: InstitutionDetail }) {
  const t = useTranslations("institutions.detail.privateLessonCounting");
  const { isAdmin } = usePermissions();
  const errorText = useApiErrorMessage();
  const inEdoras = !institution.missingInEdoras;
  const query = useInstitutionPrivateLessonCounting(institution.id, inEdoras);
  const mutation = useSetPrivateLessonCounting(institution.id);
  const [pending, setPending] = useState<PrivateLessonCountMode | null>(null);

  if (!inEdoras) return null;

  const modeLabel = (mode: PrivateLessonCountMode) => t(`modes.${mode}.label`);
  const state = query.data;
  const options = PRIVATE_LESSON_COUNT_MODES.map((mode) => ({
    value: mode,
    label: modeLabel(mode),
    disabled: !isAdmin || mutation.isPending,
  }));

  return (
    <SectionCard icon={ListOrdered} title={t("title")}>
      {query.isLoading ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : query.isError ? (
        <QueryErrorState onRetry={() => query.refetch()} />
      ) : state ? (
        <div className="space-y-3">
          <p className="text-sm font-medium">{t("question")}</p>
          <SegmentedControl
            aria-label={t("title")}
            value={state.mode}
            options={options}
            onValueChange={(mode) => {
              if (mode !== state.mode) setPending(mode);
            }}
          />
          <p className="text-xs text-muted-foreground">{t(`modes.${state.mode}.description`)}</p>
          <p className="text-[11px] text-muted-foreground">
            {mutation.isPending
              ? t("saving")
              : state.isDefault
                ? t("defaultNote")
                : state.updatedAt
                  ? state.updatedBy
                    ? t("updatedBy", { date: formatDateTime(state.updatedAt), by: updatedByLabel(state.updatedBy, t("byInstitution")) })
                    : t("updatedAt", { date: formatDateTime(state.updatedAt) })
                  : null}
          </p>
        </div>
      ) : null}
      <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {isAdmin ? t("note") : t("adminOnly")}
      </p>

      <Dialog open={pending !== null} onOpenChange={(open) => (open ? null : setPending(null))}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("confirmTitle")}</DialogTitle>
            <DialogDescription>
              {pending ? t("confirmDescription", { name: institution.name, mode: modeLabel(pending) }) : null}
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2 text-sm">
            {(["confirmPast", "confirmQuota", "confirmMobile"] as const).map((key) => (
              <li key={key} className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-xs">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                {t(key)}
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)} disabled={mutation.isPending}>
              {t("cancel")}
            </Button>
            <Button
              disabled={!pending || mutation.isPending}
              onClick={() => {
                if (!pending) return;
                const mode = pending;
                mutation.mutate(
                  { mode, expectedMode: state?.mode },
                  {
                    onSuccess: () => {
                      toast.success(t("changedToast", { mode: modeLabel(mode) }));
                      setPending(null);
                    },
                    onError: (e) => toast.error(errorText(e)),
                  }
                );
              }}
            >
              {mutation.isPending ? t("saving") : t("confirmAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}

/** Edoras'taki iz: CRM'den `crm:<ad>`; kurum yöneticisi panelden yazınca kullanıcı kimliği (gösterilmez). */
function updatedByLabel(updatedBy: string, institutionLabel: string): string {
  return updatedBy.startsWith("crm:") ? updatedBy.slice(4) || institutionLabel : institutionLabel;
}
