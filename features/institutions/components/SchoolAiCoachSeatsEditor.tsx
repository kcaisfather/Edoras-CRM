"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { SCHOOL_AI_COACH_SEAT_LIMIT_MAX } from "@/lib/domain/individual/school-ai-coach";
import { useSetSchoolAiCoachSeatLimit } from "../mutations";
import { useSchoolAiCoachSeats } from "../queries";

/**
 * "Kurum öder" AI Koç koltuk sayısı (Edoras 465, KO1/KO2) — Panel modülleri kartında anahtar satırının altında.
 * Sayıyı ADMIN yazar (sözleşme); hangi öğrencinin koltuk alacağını kurum yöneticisi panelde seçer. Doluluğun altına
 * inmek serbest: verilmiş koltuklar kalır, yalnız yeni koltuk verilemez.
 */
export function SchoolAiCoachSeatsEditor({
  institutionId,
  isAdmin,
  moduleOn,
}: {
  institutionId: string;
  isAdmin: boolean;
  moduleOn: boolean;
}) {
  const t = useTranslations("institutions.detail.modules.seats");
  const errorText = useApiErrorMessage();
  const query = useSchoolAiCoachSeats(institutionId);
  const mutation = useSetSchoolAiCoachSeatLimit(institutionId);
  const [draft, setDraft] = useState<string | null>(null);

  if (query.isLoading) return null;
  if (query.isError) return <p className="text-xs text-destructive">{t("loadError")}</p>;
  const seats = query.data ?? null;
  if (!seats) return <p className="text-xs text-muted-foreground">{t("missing")}</p>;

  const value = draft ?? String(seats.limit);
  const parsed = /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN;
  const valid = Number.isInteger(parsed) && parsed >= 0 && parsed <= SCHOOL_AI_COACH_SEAT_LIMIT_MAX;
  const changed = valid && parsed !== seats.limit;

  function save() {
    if (!changed) return;
    mutation.mutate(
      { limit: parsed },
      {
        onSuccess: () => {
          setDraft(null);
          toast.success(t("savedToast", { limit: parsed }));
        },
        onError: (e) => toast.error(errorText(e)),
      }
    );
  }

  return (
    <div className="mt-2 space-y-1.5 rounded-lg border border-border bg-background p-2.5">
      <p className="text-xs font-semibold">{t("usage", { used: seats.used, limit: seats.limit })}</p>
      {isAdmin ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <label htmlFor={`seats-${institutionId}`} className="text-xs text-muted-foreground">
            {t("label")}
          </label>
          <Input
            id={`seats-${institutionId}`}
            inputMode="numeric"
            className="h-8 w-24"
            value={value}
            onChange={(event) => setDraft(event.target.value)}
            disabled={mutation.isPending}
            aria-invalid={!valid}
          />
          <Button type="submit" size="sm" disabled={!changed || mutation.isPending}>
            {mutation.isPending ? t("saving") : t("save")}
          </Button>
        </form>
      ) : null}
      <p className="text-[11px] text-muted-foreground">
        {seats.limit < seats.used ? t("overNote") : moduleOn ? t("note") : t("offNote")}
      </p>
    </div>
  );
}
