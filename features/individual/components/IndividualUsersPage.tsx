"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Info, Loader2, Search } from "lucide-react";
import { QueryErrorState } from "@/components/query-error-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import { apiErrorFieldDetail } from "@/lib/api/errors";
import { USER_LOOKUP_MAX_LENGTH, parseUserLookupQuery, type UserLookupResult } from "@/lib/domain/individual/user-lookup";
import { cn } from "@/lib/utils";
import { useUserLookup, type UserLookupTarget } from "../queries";
import { IndividualAccessGuard } from "./IndividualAccessGuard";
import { IndividualUserCard, useAccountKindLabel } from "./IndividualUserCard";
import { formatTimestampDay } from "./format";

/**
 * Bireysel → Kullanıcı ara (G9, CG1–CG4). Tek kutu: cep telefonu ya da e-posta, TAM eşleşme (ad / parça araması ve
 * liste yok). Bulunan tek hesabın kartı açılır; seyrek durumda birden çok hesap eşleşirse kısa bir seçim listesi
 * gelir. Arama URL'ye yazılmaz (telefon / e-posta tarayıcı geçmişine düşmesin). Yalnız ADMIN (menü, sayfa kapısı, uçlar).
 */
export function IndividualUsersPage() {
  return (
    <IndividualAccessGuard>
      <UsersLookup />
    </IndividualAccessGuard>
  );
}

function sameTarget(a: UserLookupTarget | null, b: UserLookupTarget): boolean {
  return a !== null && a.kind === b.kind && a.value === b.value;
}

function UsersLookup() {
  const t = useTranslations("individual.users");
  const [text, setText] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [target, setTarget] = useState<UserLookupTarget | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const helpId = useId();
  const errorId = useId();
  const q = useUserLookup(target);

  const go = (next: UserLookupTarget) => {
    if (sameTarget(target, next)) void q.refetch();
    else setTarget(next);
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsed = parseUserLookupQuery(text);
    if (!parsed) {
      setInputError(t("invalidQuery"));
      inputRef.current?.focus();
      return;
    }
    setInputError(null);
    // Kanonik biçim gider: aynı numaranın farklı yazımı aynı sonuca düşer.
    go({ kind: "query", value: parsed.kind === "phone" ? parsed.phone : parsed.email });
  };

  const clear = () => {
    setTarget(null);
    setText("");
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  // Sunucu girdiyi reddettiyse (istemci kuralıyla aynı; yine de) metni kutunun altında göster.
  const serverInputError = q.error instanceof ApiError && q.error.status === 400 ? (apiErrorFieldDetail(q.error) ?? t("invalidQuery")) : null;
  const shownError = inputError ?? serverInputError;
  const data = target ? q.data : undefined;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <p className="text-sm text-muted-foreground">{t("description")}</p>

      <search>
        <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-1.5">
          <Label htmlFor={inputId}>{t("searchLabel")}</Label>
          <div className="flex gap-2">
            <Input
              ref={inputRef}
              id={inputId}
              name="q"
              type="search"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (inputError) setInputError(null);
              }}
              maxLength={USER_LOOKUP_MAX_LENGTH}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              required
              aria-invalid={shownError ? true : undefined}
              aria-describedby={shownError ? `${errorId} ${helpId}` : helpId}
              className="h-10"
            />
            <Button type="submit" className="h-10" disabled={q.isFetching} aria-busy={q.isFetching}>
              {q.isFetching ? <Loader2 className="animate-spin" /> : <Search />}
              {t("searchButton")}
            </Button>
          </div>
          {shownError ? (
            <p id={errorId} className="text-sm text-destructive">
              {shownError}
            </p>
          ) : null}
          <p id={helpId} className="text-xs text-muted-foreground">
            {t("searchHelp")}
          </p>
        </form>
      </search>

      <LookupStatus target={target} isFetching={q.isFetching} data={data} />

      {!target ? null : q.isPending ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : q.isError ? (
        serverInputError ? null : <QueryErrorState onRetry={() => void q.refetch()} />
      ) : data?.result === "not_found" ? (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>{t("notFound")}</AlertDescription>
        </Alert>
      ) : data?.result === "choices" ? (
        <ChoiceList choices={data.choices} onPick={(userId) => go({ kind: "user", value: userId })} />
      ) : data?.result === "card" ? (
        <div className={cn(q.isFetching && "opacity-60 transition-opacity")}>
          <IndividualUserCard card={data.card} onDeleted={clear} />
        </div>
      ) : null}
    </div>
  );
}

/** Ekran okuyucuya kısa sonuç (kartın tamamı okunmasın diye ayrı, hep yerinde duran bir durum satırı). */
function LookupStatus({
  target,
  isFetching,
  data,
}: {
  target: UserLookupTarget | null;
  isFetching: boolean;
  data: UserLookupResult | undefined;
}) {
  const t = useTranslations("individual.users");
  let message = "";
  if (target && isFetching) message = t("searching");
  else if (data?.result === "not_found") message = t("notFound");
  else if (data?.result === "choices") message = t("statusChoices", { count: data.choices.length });
  else if (data?.result === "card") message = t("statusFound");
  return (
    <p role="status" className="sr-only">
      {message}
    </p>
  );
}

function ChoiceList({
  choices,
  onPick,
}: {
  choices: Extract<UserLookupResult, { result: "choices" }>["choices"];
  onPick: (userId: string) => void;
}) {
  const t = useTranslations("individual.users");
  const kindLabel = useAccountKindLabel();
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">{t("choicesTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("choicesHint")}</p>
      <ul className="divide-y divide-border/60 rounded-2xl border border-border/60 bg-card/60">
        {choices.map((c) => (
          <li key={c.userId}>
            <button
              type="button"
              onClick={() => onPick(c.userId)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{c.fullName ?? t("unknownName")}</span>
                <span className="block text-xs text-muted-foreground">
                  {kindLabel(c.account)}
                  {c.createdAt ? ` · ${t("choiceCreated", { date: formatTimestampDay(c.createdAt) })}` : ""}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
