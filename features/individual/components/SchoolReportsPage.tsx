"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Download, Info, Loader2, Merge, Undo2 } from "lucide-react";
import { QueryErrorState } from "@/components/query-error-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiErrorFieldDetail } from "@/lib/api/errors";
import { suggestSameSchool, type SchoolReportGroup, type SchoolReportList } from "@/lib/domain/individual/school-reports";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { cn } from "@/lib/utils";
import { individualApi } from "../api";
import { useMergeSchools } from "../mutations";
import { useSchoolReports } from "../queries";
import { IndividualAccessGuard } from "./IndividualAccessGuard";

const TABLE_CLASS = "[&_th]:whitespace-nowrap [&_thead_tr]:bg-muted/40";
const REGION_CLASS = "overflow-x-auto rounded-2xl border border-border/60 bg-card/60";
const collator = new Intl.Collator("tr-TR");

/**
 * Bireysel → Okul raporları (B2C görev 127, OR1–OR7). Türkiye geneli denemenin sıralar yayınlandıktan sonraki okul/kurum
 * listesi: kodla gelenler dershaneye (isimli ilk 10), kodsuzlar yazdıkları okul adına (isimsiz). Her satırda "PDF indir";
 * okul adı satırında "Birleştir" (aynı ildeki başka bir okul adına). Okula otomatik gönderim YOK. Yalnız ADMIN.
 */
export function SchoolReportsPage() {
  return (
    <IndividualAccessGuard>
      <SchoolReportsContent />
    </IndividualAccessGuard>
  );
}

function SchoolReportsContent() {
  const t = useTranslations("individual.schoolReports");
  const errorText = useApiErrorMessage();
  const q = useSchoolReports();
  const [search, setSearch] = useState("");
  const [mergeSource, setMergeSource] = useState<SchoolReportGroup | null>(null);

  const data = q.data;
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("tr-TR");
    if (!data || !needle) return data?.groups ?? [];
    return data.groups.filter((g) =>
      [g.label, g.province, ...g.variants].some((v) => v.toLocaleLowerCase("tr-TR").includes(needle))
    );
  }, [data, search]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("scopeNote")}
      </p>

      {q.isLoading ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : q.isError || !data ? (
        apiErrorFieldDetail(q.error) ? (
          <Alert>
            <AlertDescription>{apiErrorFieldDetail(q.error)}</AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-2">
            <QueryErrorState onRetry={() => void q.refetch()} />
            <p className="text-xs text-muted-foreground">{errorText(q.error)}</p>
          </div>
        )
      ) : (
        <div className={cn("space-y-4", q.isFetching && "opacity-60 transition-opacity")}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground tabular-nums">
              {t("summary", { exam: data.exam.title, count: data.groups.length, unassigned: data.unassigned })}
            </p>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              className="sm:max-w-xs"
            />
          </div>
          <GroupsTable groups={filtered} examId={data.exam.id} onMerge={setMergeSource} />
          <MergesSection data={data} />
        </div>
      )}

      {mergeSource && data ? (
        <MergeDialog source={mergeSource} groups={data.groups} onClose={() => setMergeSource(null)} />
      ) : null}
    </div>
  );
}

function GroupsTable({
  groups,
  examId,
  onMerge,
}: {
  groups: SchoolReportGroup[];
  examId: string;
  onMerge: (g: SchoolReportGroup) => void;
}) {
  const t = useTranslations("individual.schoolReports");
  if (groups.length === 0) return <p className="text-sm text-muted-foreground">{t("empty")}</p>;
  return (
    <div className={REGION_CLASS}>
      <Table className={TABLE_CLASS}>
        <TableHeader>
          <TableRow>
            <TableHead>{t("colName")}</TableHead>
            <TableHead>{t("colKind")}</TableHead>
            <TableHead>{t("colProvince")}</TableHead>
            <TableHead className="text-right">{t("colCount")}</TableHead>
            <TableHead className="text-right">
              <span className="sr-only">{t("colActions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((g) => (
            <TableRow key={g.key}>
              <TableCell>
                <div className="font-medium">{g.label}</div>
                {g.variants.length > 1 ? (
                  <div className="max-w-md truncate text-xs text-muted-foreground" title={g.variants.join(" · ")}>
                    {t("variants", { list: g.variants.slice(1, 4).join(" · ") })}
                  </div>
                ) : null}
              </TableCell>
              <TableCell className="text-muted-foreground">{g.kind === "institution" ? t("kindInstitution") : t("kindSchool")}</TableCell>
              <TableCell>{g.province}</TableCell>
              <TableCell className="text-right tabular-nums">{g.participantCount}</TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  {g.kind === "school" ? (
                    <Button size="sm" variant="ghost" onClick={() => onMerge(g)}>
                      <Merge />
                      {t("merge")}
                    </Button>
                  ) : null}
                  <PdfButton group={g} examId={examId} />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function PdfButton({ group, examId }: { group: SchoolReportGroup; examId: string }) {
  const t = useTranslations("individual.schoolReports");
  const errorText = useApiErrorMessage();
  const [pending, setPending] = useState(false);

  const download = async () => {
    setPending(true);
    try {
      const blob = await individualApi.schoolReportPdf(group.key, examId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `okul-raporu-${group.label.toLocaleLowerCase("tr-TR").replace(/[^a-z0-9çğıöşü]+/g, "-")}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(apiErrorFieldDetail(err) ?? errorText(err, t("pdfFailed")));
    } finally {
      setPending(false);
    }
  };

  return (
    <Button size="sm" variant="outline" onClick={() => void download()} disabled={pending} aria-busy={pending}>
      {pending ? <Loader2 className="animate-spin" /> : <Download />}
      {t("pdf")}
    </Button>
  );
}

function MergeDialog({
  source,
  groups,
  onClose,
}: {
  source: SchoolReportGroup;
  groups: SchoolReportGroup[];
  onClose: () => void;
}) {
  const t = useTranslations("individual.schoolReports");
  const errorText = useApiErrorMessage();
  const merge = useMergeSchools();
  const suggested = useMemo(() => new Set(suggestSameSchool(source, groups).map((g) => g.key)), [source, groups]);
  const candidates = useMemo(
    () =>
      groups
        .filter((g) => g.kind === "school" && g.key !== source.key && g.provinceKey === source.provinceKey)
        .sort((a, b) => Number(suggested.has(b.key)) - Number(suggested.has(a.key)) || collator.compare(a.label, b.label)),
    [groups, source, suggested]
  );
  const [target, setTarget] = useState<string>(candidates[0]?.key ?? "");

  const submit = () => {
    merge.mutate(
      { sourceKey: source.key, targetKey: target },
      {
        onSuccess: () => {
          toast.success(t("merged"));
          onClose();
        },
        onError: (err) => toast.error(apiErrorFieldDetail(err) ?? errorText(err, t("mergeFailed"))),
      }
    );
  };

  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("mergeTitle", { name: source.label })}</DialogTitle>
          <DialogDescription>{t("mergeDescription", { province: source.province })}</DialogDescription>
        </DialogHeader>
        {candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("mergeNoCandidates")}</p>
        ) : (
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger aria-label={t("mergeTarget")}>
              <SelectValue placeholder={t("mergeTarget")} />
            </SelectTrigger>
            <SelectContent>
              {candidates.map((g) => (
                <SelectItem key={g.key} value={g.key}>
                  {suggested.has(g.key) ? t("suggestedOption", { name: g.label, count: g.participantCount }) : t("option", { name: g.label, count: g.participantCount })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button onClick={submit} disabled={!target || merge.isPending} aria-busy={merge.isPending}>
            {merge.isPending ? <Loader2 className="animate-spin" /> : <Merge />}
            {t("mergeConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MergesSection({ data }: { data: SchoolReportList }) {
  const t = useTranslations("individual.schoolReports");
  const errorText = useApiErrorMessage();
  const merge = useMergeSchools();
  if (data.merges.length === 0) return null;
  return (
    <section className="space-y-2" aria-labelledby="school-merges-title">
      <h2 id="school-merges-title" className="text-base font-semibold">
        {t("mergesTitle")}
      </h2>
      <ul className="space-y-1 text-sm">
        {data.merges.map((m) => (
          <li key={`${m.provinceKey}|${m.aliasKey}`} className="flex items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2">
            <span>{t("mergeLine", { alias: m.aliasKey, canonical: m.canonicalKey, province: m.provinceKey })}</span>
            <Button
              size="sm"
              variant="ghost"
              disabled={merge.isPending}
              onClick={() =>
                merge.mutate(
                  { action: "unmerge", provinceKey: m.provinceKey, aliasKey: m.aliasKey },
                  {
                    onSuccess: () => toast.success(t("unmerged")),
                    onError: (err) => toast.error(apiErrorFieldDetail(err) ?? errorText(err, t("mergeFailed"))),
                  }
                )
              }
            >
              <Undo2 />
              {t("unmerge")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
