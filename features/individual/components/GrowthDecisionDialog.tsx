"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { GrowthAdRow, GrowthDecision } from "@/lib/domain/individual/growth";
import {
  GROWTH_TEXT_MAX,
  GROWTH_TITLE_MAX,
  growthDecisionSchema,
  type GrowthDecisionCloseInput,
} from "@/lib/domain/individual/growth-schemas";
import { useCloseGrowthDecision, useCreateGrowthDecision } from "../mutations";
import { fieldErrors, GROWTH_TEXTAREA, GrowthField, GrowthFormDialog } from "./GrowthFormDialog";

export interface DecisionDraft {
  armId: string | null;
  title: string;
  /** Öneriden geldiyse o anki öneri ve sayılar karara eklenir. */
  fromModel: boolean;
}

/** Radix Select boş değer kabul etmez. */
const GENERAL = "general";

export function GrowthDecisionDialog({ draft, ads, onClose }: { draft: DecisionDraft; ads: GrowthAdRow[]; onClose: () => void }) {
  const t = useTranslations("individual.growth.decisions.form");
  const tDecisions = useTranslations("individual.growth.decisions");
  const create = useCreateGrowthDecision();
  const [form, setForm] = useState({ armId: draft.armId, title: draft.title.slice(0, GROWTH_TITLE_MAX), expectation: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = () => {
    const parsed = growthDecisionSchema.safeParse({ ...form, fromModel: draft.fromModel });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    create.mutate(parsed.data, {
      onSuccess: () => {
        toast.success(t("saved"));
        onClose();
      },
    });
  };

  return (
    <GrowthFormDialog
      formId="growth-decision-form"
      title={t("title")}
      description={t("description")}
      submitLabel={t("save")}
      pending={create.isPending}
      error={create.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <GrowthField id="gk-arm" label={t("ad")}>
        {(a11y) => (
          <Select value={form.armId ?? GENERAL} onValueChange={(v) => setForm((f) => ({ ...f, armId: v === GENERAL ? null : v }))}>
            <SelectTrigger {...a11y}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={GENERAL}>{tDecisions("general")}</SelectItem>
              {ads.map(({ arm }) => (
                <SelectItem key={arm.id} value={arm.id}>
                  {arm.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </GrowthField>
      <GrowthField id="gk-title" label={t("decision")} error={errors.title} help={draft.fromModel ? t("modelNote") : undefined}>
        {(a11y) => (
          <Input {...a11y} value={form.title} maxLength={GROWTH_TITLE_MAX} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
        )}
      </GrowthField>
      <GrowthField id="gk-expectation" label={t("expectation")} error={errors.expectation}>
        {(a11y) => (
          <textarea
            {...a11y}
            className={GROWTH_TEXTAREA}
            value={form.expectation}
            maxLength={GROWTH_TEXT_MAX}
            placeholder={t("expectationPlaceholder")}
            onChange={(e) => setForm((f) => ({ ...f, expectation: e.target.value }))}
          />
        )}
      </GrowthField>
    </GrowthFormDialog>
  );
}

/** Kararı kapat (uygulandı / vazgeçildi) ya da kapanmış kararın sonucunu yaz. */
export function GrowthDecisionCloseDialog({ decision, onClose }: { decision: GrowthDecision; onClose: () => void }) {
  const t = useTranslations("individual.growth.decisions.closeForm");
  const tStatus = useTranslations("individual.growth.decisions.statuses");
  const close = useCloseGrowthDecision();
  const [status, setStatus] = useState<GrowthDecisionCloseInput["status"]>(decision.status === "rejected" ? "rejected" : "applied");
  const [outcome, setOutcome] = useState(decision.outcome ?? "");

  const submit = () =>
    close.mutate(
      { id: decision.id, input: { status, outcome: outcome.trim() || null } },
      {
        onSuccess: () => {
          toast.success(t("saved"));
          onClose();
        },
      }
    );

  return (
    <GrowthFormDialog
      formId="growth-close-form"
      title={t("title")}
      description={decision.title}
      submitLabel={t("save")}
      pending={close.isPending}
      error={close.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <GrowthField id="gc-status" label={t("status")}>
        {(a11y) => (
          <Select value={status} onValueChange={(v) => setStatus(v as GrowthDecisionCloseInput["status"])}>
            <SelectTrigger {...a11y}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["applied", "rejected"] as const).map((s) => (
                <SelectItem key={s} value={s}>
                  {tStatus(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </GrowthField>
      <GrowthField id="gc-outcome" label={t("outcome")} help={t("outcomeHelp")}>
        {(a11y) => (
          <textarea {...a11y} className={GROWTH_TEXTAREA} value={outcome} maxLength={GROWTH_TEXT_MAX} onChange={(e) => setOutcome(e.target.value)} />
        )}
      </GrowthField>
    </GrowthFormDialog>
  );
}
