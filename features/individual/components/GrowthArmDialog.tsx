"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GROWTH_AUDIENCES, GROWTH_CHANNELS, type GrowthArmRecord, type GrowthAudience, type GrowthChannel } from "@/lib/domain/individual/growth";
import { parseReportNumber } from "@/lib/domain/individual/growth-paste";
import { GROWTH_NAME_MAX, GROWTH_TEXT_MAX, growthArmSchema } from "@/lib/domain/individual/growth-schemas";
import { useSaveGrowthArm } from "../mutations";
import { fieldErrors, GROWTH_TEXTAREA, GrowthField, GrowthFormDialog, serverFieldErrors } from "./GrowthFormDialog";

/**
 * Reklam ekle (`arm` null) ya da düzenle. Kural sunucuyla aynı şema. Reklam hesabından okunan kayıtta bütçe ve yayın durumu
 * sorulmaz: sonraki okuma üzerine yazar.
 */
export function GrowthArmDialog({ arm, onClose }: { arm: GrowthArmRecord | null; onClose: () => void }) {
  const t = useTranslations("individual.growth.armForm");
  const tAds = useTranslations("individual.growth.ads");
  const save = useSaveGrowthArm();
  const automatic = arm !== null && arm.externalId !== null;
  const [form, setForm] = useState(() => ({
    name: arm?.name ?? "",
    tag: arm?.tag ?? "",
    channel: arm?.channel ?? ("instagram" as GrowthChannel),
    audience: arm?.audience ?? ("student" as GrowthAudience),
    budget: arm ? (arm.dailyBudgetKurus / 100).toLocaleString("tr-TR") : "",
    startedOn: arm?.startedOn ?? "",
    note: arm?.note ?? "",
    active: arm?.active ?? true,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const submit = () => {
    const { budget, ...rest } = form;
    const lira = budget.trim() === "" ? null : parseReportNumber(budget);
    const parsed = growthArmSchema.safeParse({ ...rest, dailyBudgetKurus: lira === null ? null : Math.round(lira * 100) });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    save.mutate(
      { id: arm?.id ?? null, input: parsed.data },
      {
        onSuccess: () => {
          toast.success(t("saved"));
          onClose();
        },
        onError: (err) => setErrors(serverFieldErrors(err)),
      }
    );
  };

  return (
    <GrowthFormDialog
      formId="growth-arm-form"
      title={t(arm ? "editTitle" : "createTitle")}
      description={t(automatic ? "automatic" : "description")}
      submitLabel={t("save")}
      pending={save.isPending}
      error={save.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <GrowthField id="ga-name" label={t("name")} error={errors.name}>
        {(a11y) => (
          <Input {...a11y} value={form.name} maxLength={GROWTH_NAME_MAX} placeholder={t("namePlaceholder")} onChange={(e) => set("name", e.target.value)} />
        )}
      </GrowthField>
      <GrowthField id="ga-tag" label={t("tag")} help={t("tagHelp")} error={errors.tag}>
        {(a11y) => (
          <Input {...a11y} value={form.tag} maxLength={80} autoComplete="off" spellCheck={false} className="font-mono" onChange={(e) => set("tag", e.target.value)} />
        )}
      </GrowthField>
      <div className="grid gap-4 sm:grid-cols-2">
        <GrowthField id="ga-channel" label={t("channel")}>
          {(a11y) => (
            <Select value={form.channel} onValueChange={(v) => set("channel", v as GrowthChannel)}>
              <SelectTrigger {...a11y}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GROWTH_CHANNELS.map((c) => (
                  <SelectItem key={c} value={c}>
                    {tAds(`channels.${c}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </GrowthField>
        <GrowthField id="ga-audience" label={t("audience")}>
          {(a11y) => (
            <Select value={form.audience} onValueChange={(v) => set("audience", v as GrowthAudience)}>
              <SelectTrigger {...a11y}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GROWTH_AUDIENCES.map((a) => (
                  <SelectItem key={a} value={a}>
                    {tAds(`audiences.${a}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </GrowthField>
        {automatic ? null : (
          <GrowthField id="ga-budget" label={t("budget")} error={errors.dailyBudgetKurus}>
            {(a11y) => <Input {...a11y} inputMode="decimal" value={form.budget} placeholder="80" onChange={(e) => set("budget", e.target.value)} />}
          </GrowthField>
        )}
        <GrowthField id="ga-started" label={t("startedOn")} error={errors.startedOn}>
          {(a11y) => <Input {...a11y} type="date" value={form.startedOn} onChange={(e) => set("startedOn", e.target.value)} />}
        </GrowthField>
      </div>
      <GrowthField id="ga-note" label={t("note")} error={errors.note}>
        {(a11y) => (
          <textarea {...a11y} className={GROWTH_TEXTAREA} value={form.note} maxLength={GROWTH_TEXT_MAX} onChange={(e) => set("note", e.target.value)} />
        )}
      </GrowthField>
      {automatic ? null : (
        <div className="flex items-center gap-2">
          <Checkbox id="ga-active" checked={form.active} onCheckedChange={(v) => set("active", v === true)} />
          <Label htmlFor="ga-active" className="font-normal">
            {t("active")}
          </Label>
        </div>
      )}
    </GrowthFormDialog>
  );
}
