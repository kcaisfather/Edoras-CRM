"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { GrowthAdRow, GrowthDayRecord } from "@/lib/domain/individual/growth";
import { parseGrowthPaste, parseReportNumber } from "@/lib/domain/individual/growth-paste";
import { GROWTH_DAY_MIN, growthDaysSchema, type GrowthDayInput } from "@/lib/domain/individual/growth-schemas";
import { addDays } from "@/lib/domain/institutions/rules";
import { cn } from "@/lib/utils";
import { useSaveGrowthDays } from "../mutations";
import { useGrowthDays } from "../queries";
import { GROWTH_TEXTAREA, GrowthField, GrowthFormDialog } from "./GrowthFormDialog";
import { formatIsoDay, formatKurus } from "./format";

/** Pencerede gösterilen girilmiş son gün sayısı. */
const RECENT_DAYS = 14;
const COUNT = new Intl.NumberFormat("tr-TR");

type Mode = "single" | "paste";
const blankNumbers = { spend: "", impressions: "", clicks: "" };

/** Tek günü elle ya da reklam panelinden kopyalanan birçok günü birden kaydeder; hatalı satır varken kaydedilmez. */
export function GrowthDaysDialog({
  initialArmId,
  ads,
  today,
  onClose,
}: {
  initialArmId: string;
  ads: GrowthAdRow[];
  today: string;
  onClose: () => void;
}) {
  const t = useTranslations("individual.growth.daysForm");
  const save = useSaveGrowthDays();
  const [armId, setArmId] = useState(initialArmId);
  const [mode, setMode] = useState<Mode>("single");
  const [day, setDay] = useState(addDays(today, -1));
  const [numbers, setNumbers] = useState(blankNumbers);
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const recorded = useGrowthDays(armId).data ?? [];

  const pasted = parseGrowthPaste(text, today);
  const pasteProblem = pasted.missingColumns.length > 0 || pasted.errors.length > 0 || pasted.tooMany;
  const disabled = mode === "paste" && (pasteProblem || pasted.rows.length === 0);

  /** Girilmiş bir gün seçilince sayıları forma gelir (düzeltmek için). */
  const pick = (record: GrowthDayRecord) => {
    setMode("single");
    setDay(record.day);
    setNumbers({
      spend: (record.spendKurus / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2 }),
      impressions: String(record.impressions),
      clicks: String(record.clicks),
    });
  };

  const singleRow = (): Partial<GrowthDayInput> | null => {
    const spend = numbers.spend.trim() === "" ? null : parseReportNumber(numbers.spend);
    const impressions = parseReportNumber(numbers.impressions);
    const clicks = parseReportNumber(numbers.clicks);
    if (spend === null || impressions === null || clicks === null) return null;
    return { day, spendKurus: Math.round(spend * 100), impressions, clicks };
  };

  const submit = () => {
    if (disabled) return;
    const rows = mode === "paste" ? pasted.rows : [singleRow()];
    const parsed = growthDaysSchema(today).safeParse({ armId, rows });
    setInvalid(!parsed.success);
    if (!parsed.success) return;
    save.mutate(parsed.data, {
      onSuccess: ({ saved }) => {
        toast.success(t("saved", { count: saved }));
        onClose();
      },
    });
  };

  return (
    <GrowthFormDialog
      formId="growth-days-form"
      title={t("title")}
      description={t("description")}
      submitLabel={t("save")}
      pending={save.isPending}
      disabled={disabled}
      error={save.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <GrowthField id="gd-arm" label={t("ad")}>
        {(a11y) => (
          <Select value={armId} onValueChange={setArmId}>
            <SelectTrigger {...a11y}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ads.map(({ arm }) => (
                <SelectItem key={arm.id} value={arm.id}>
                  {arm.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </GrowthField>
      <SegmentedControl<Mode>
        aria-label={t("mode")}
        value={mode}
        onValueChange={setMode}
        options={[
          { value: "single", label: t("single") },
          { value: "paste", label: t("paste") },
        ]}
      />

      {mode === "single" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <GrowthField id="gd-day" label={t("day")}>
              {(a11y) => <Input {...a11y} type="date" min={GROWTH_DAY_MIN} max={today} value={day} onChange={(e) => setDay(e.target.value)} />}
            </GrowthField>
            {(["spend", "impressions", "clicks"] as const).map((key) => (
              <GrowthField key={key} id={`gd-${key}`} label={t(key)}>
                {(a11y) => (
                  <Input
                    {...a11y}
                    inputMode={key === "spend" ? "decimal" : "numeric"}
                    value={numbers[key]}
                    onChange={(e) => setNumbers((n) => ({ ...n, [key]: e.target.value }))}
                  />
                )}
              </GrowthField>
            ))}
          </div>
          {invalid ? (
            <p role="alert" className="text-xs text-destructive">
              {t("invalid")}
            </p>
          ) : null}
        </>
      ) : (
        <div className="space-y-2">
          <GrowthField id="gd-paste" label={t("pasteLabel")} help={t("pasteHelp")}>
            {(a11y) => (
              <textarea
                {...a11y}
                className={cn(GROWTH_TEXTAREA, "min-h-40 font-mono")}
                spellCheck={false}
                placeholder={"29.12.2026\t80,50\t1.200\t35"}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            )}
          </GrowthField>
          {text.trim() === "" ? null : (
            <div role="status" className="space-y-1 text-sm">
              {pasted.missingColumns.length > 0 ? (
                <p className="text-destructive">{t("missingColumns", { columns: pasted.missingColumns.map((c) => t(c)).join(", ") })}</p>
              ) : (
                <p>{t("summary", { count: pasted.rows.length, spend: formatKurus(pasted.rows.reduce((sum, r) => sum + r.spendKurus, 0)) })}</p>
              )}
              {pasted.tooMany ? <p className="text-destructive">{t("tooMany")}</p> : null}
              {pasted.errors.length > 0 ? (
                <>
                  <ul className="max-h-32 overflow-y-auto text-xs text-destructive">
                    {pasted.errors.map((e) => (
                      <li key={e.line}>{t("line", { line: e.line, message: t(`issues.${e.issue}`) })}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">{t("fixErrors")}</p>
                </>
              ) : null}
            </div>
          )}
        </div>
      )}

      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">{t("recent")}</p>
        {recorded.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("none")}</p>
        ) : (
          <ul className="max-h-40 divide-y divide-border/60 overflow-y-auto rounded-md border border-border/60 text-xs">
            {recorded.slice(0, RECENT_DAYS).map((r) => (
              <li key={r.day}>
                <button
                  type="button"
                  onClick={() => pick(r)}
                  className="flex min-h-8 w-full items-center justify-between gap-3 px-3 text-left tabular-nums hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span>{formatIsoDay(r.day)}</span>
                  <span className="text-muted-foreground">
                    {formatKurus(r.spendKurus)} · {COUNT.format(r.impressions)} · {COUNT.format(r.clicks)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </GrowthFormDialog>
  );
}
