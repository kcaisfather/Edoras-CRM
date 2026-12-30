"use client";

import { useTranslations } from "next-intl";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FUNNEL_STEPS, stepRate, type Funnel, type FunnelStep, type GrowthReport, type GrowthSourceRow } from "@/lib/domain/individual/growth";
import { cn } from "@/lib/utils";
import { formatIsoDay, formatPercent } from "./format";

export const GROWTH_REGION =
  "overflow-x-auto rounded-2xl border border-border/60 bg-card/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
export const GROWTH_TABLE = "[&_td]:whitespace-nowrap [&_th]:whitespace-nowrap [&_thead_tr]:bg-muted/40";

/** Adımın sayısı: şimdiye kadar yapan herkes; altında süresi dolanların oranı ve erken olanlar. */
function StepValue({ step, large = false }: { step: FunnelStep; large?: boolean }) {
  const t = useTranslations("individual.growth.funnel");
  const base = step.measurable + step.early;
  const rate = stepRate(step);
  return (
    <>
      <span className={cn("block tabular-nums", large ? "text-2xl font-semibold" : base === 0 ? "text-muted-foreground" : "font-medium")}>
        {base === 0 ? "—" : step.done + step.earlyDone}
      </span>
      {step.measurable > 0 ? (
        <span className="block text-xs text-muted-foreground tabular-nums">
          {t("ratio", { done: step.done, base: step.measurable })}
          {rate === null ? "" : ` · ${formatPercent(rate)}`}
        </span>
      ) : null}
      {step.early > 0 ? (
        <span className="block text-xs text-muted-foreground tabular-nums">{t("early", { count: step.early })}</span>
      ) : null}
    </>
  );
}

function FunnelHeadCells() {
  const t = useTranslations("individual.growth.funnel.steps");
  return (["signups", ...FUNNEL_STEPS] as const).map((step) => (
    <TableHead key={step} className="text-right">
      {t(step)}
    </TableHead>
  ));
}

function FunnelCells({ funnel }: { funnel: Funnel }) {
  return (
    <>
      <TableCell className="text-right align-top font-medium tabular-nums">{funnel.signups}</TableCell>
      {FUNNEL_STEPS.map((step) => (
        <TableCell key={step} className="text-right align-top">
          <StepValue step={funnel[step]} />
        </TableCell>
      ))}
    </>
  );
}

export function GrowthFunnelSection({ report }: { report: GrowthReport }) {
  const t = useTranslations("individual.growth.funnel");
  const { funnel, weeks } = report;
  return (
    <section aria-labelledby="growth-funnel-title" className="space-y-2">
      <div>
        <h2 id="growth-funnel-title" className="text-base font-semibold">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("hint")}</p>
      </div>
      {funnel.signups === 0 ? (
        <p className="rounded-2xl border border-border/60 py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          <ol className="grid gap-px overflow-hidden rounded-2xl border border-border/60 bg-border/60 sm:grid-cols-5">
            <li className="bg-card p-4">
              <span className="block text-sm text-muted-foreground">{t("steps.signups")}</span>
              <span className="block text-2xl font-semibold tabular-nums">{funnel.signups}</span>
            </li>
            {FUNNEL_STEPS.map((step) => (
              <li key={step} className="bg-card p-4">
                <span className="block text-sm text-muted-foreground">{t(`steps.${step}`)}</span>
                <StepValue step={funnel[step]} large />
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">{t("paidNote")}</p>
          <details>
            <summary className="w-fit cursor-pointer rounded-md py-1 text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
              {t("weeks")}
            </summary>
            <div role="region" aria-label={t("weeks")} tabIndex={0} className={cn(GROWTH_REGION, "mt-2")}>
              <Table className={GROWTH_TABLE}>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("week")}</TableHead>
                    <FunnelHeadCells />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {weeks.map((row) => (
                    <TableRow key={row.week}>
                      <TableCell className="align-top font-medium tabular-nums">{formatIsoDay(row.week)}</TableCell>
                      <FunnelCells funnel={row.funnel} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

export function GrowthSourcesSection({ rows }: { rows: GrowthSourceRow[] }) {
  const t = useTranslations("individual.growth.sources");
  const tHeard = useTranslations("individual.heardFrom");
  if (rows.length === 0) return null;

  const label = ({ source, armName }: GrowthSourceRow): { name: string; kind: string | null } => {
    if (source.kind === "tag") return { name: armName ?? source.tag ?? "—", kind: t(armName ? "exact" : "unknownAd") };
    if (source.kind === "probable") return { name: armName ?? "—", kind: t("probable") };
    if (source.kind === "heard" && source.heardFrom) return { name: tHeard(source.heardFrom), kind: t("heard") };
    return { name: t(source.kind), kind: null };
  };

  return (
    <section aria-labelledby="growth-sources-title" className="space-y-2">
      <div>
        <h2 id="growth-sources-title" className="text-base font-semibold">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("hint")}</p>
      </div>
      <div role="region" aria-labelledby="growth-sources-title" tabIndex={0} className={GROWTH_REGION}>
        <Table className={GROWTH_TABLE}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("source")}</TableHead>
              <FunnelHeadCells />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const { name, kind } = label(row);
              return (
                <TableRow key={row.key}>
                  <TableCell className="align-top">
                    <span className="block max-w-64 truncate font-medium" title={name}>
                      {name}
                    </span>
                    {kind ? <span className="block text-xs text-muted-foreground">{kind}</span> : null}
                  </TableCell>
                  <FunnelCells funnel={row.funnel} />
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
