"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowLeft, ExternalLink, FlaskConical, Loader2 } from "lucide-react";
import { Link } from "@/lib/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { SidePanel, SidePanelContent, SidePanelDescription, SidePanelFooter, SidePanelHeader, SidePanelTitle } from "@/components/ui/side-panel";
import { Form } from "@/components/ui/form";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { apiErrorCode } from "@/lib/api/errors";
import { normalizeTrPhone } from "@/lib/utils/phone";
import { todayIso } from "@/lib/domain/institutions/rules";
import { demoLengthDays, isValidDemoEnd } from "@/lib/domain/institutions/demo-duration";
import { newDemoSchema, type NewDemoInput } from "@/lib/domain/institutions/schemas";
import type { DemoCredentials } from "@/lib/domain/institutions/types";
import { useCreateDemo } from "../mutations";
import { formatDate, formatPhone, PROGRAM_LABEL } from "../format";
import { ChoiceField, ContactFields, TextField, applyServerFieldErrors } from "./fields";
import { CredentialsPanel } from "./CredentialsPanel";
import { DemoEndField } from "./DemoEndField";

/** Demo süresi boş başlar: hazır süre yok, her demoda seçilir (kurucu kararı 2026-10-12). */
const EMPTY: NewDemoInput = { institutionName: "", program: "yks", contactName: "", contactPhone: "", contactEmail: "", demoEndsOn: "" };

type Step = "form" | "review" | "done";

/** Taslak: panel kapansa ya da sayfa değişse de yazılanlar kalır (başka ekrandan bilgi kopyalanırken kaybolmasın). */
const DRAFT_KEY = "edoras-crm:new-demo-draft";

function readDraft(): Partial<NewDemoInput> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Partial<NewDemoInput>) : {};
  } catch {
    return {};
  }
}

function writeDraft(values: NewDemoInput | null) {
  try {
    if (!values) window.sessionStorage.removeItem(DRAFT_KEY);
    else window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(values));
  } catch {
    // Depolama kapalıysa taslak yalnız bellekte kalır.
  }
}

/**
 * Yeni demo kurum: form → özet onayı → giriş bilgisi. Onayla birlikte canlı Edoras'ta kurum ve kurum
 * yöneticisi hesabı açılır; bu yüzden ayrı bir onay adımı var. Kural: yetkili ad soyad, kurum adı,
 * telefon ve e-posta olmadan demo açılmaz (form + sunucu + veritabanı). Demo süresi kurum bazlı: bugünden başlar,
 * bitişi formda seçilir (hızlı seçim ya da özel tarih; varsayılan yok).
 *
 * CRM adayından açılırken (`features/crm`): `initial` formu adayın bilgileriyle doldurur, `submitRequest` isteği
 * adayın demo ucuna yollar (aday aynı işlemde yeni kuruma bağlanır), `onCreated` başarıdan sonra çağrılır.
 */
export function NewDemoDialog({
  open,
  onOpenChange,
  initial,
  submitRequest,
  onCreated,
  description,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: Partial<NewDemoInput>;
  submitRequest?: (input: NewDemoInput) => Promise<DemoCredentials>;
  onCreated?: (credentials: DemoCredentials) => void;
  /** Form adımındaki açıklamanın yerine (ör. "Aday bu kuruma bağlanacak"). */
  description?: string;
}) {
  const t = useTranslations("institutions.newDemo");
  const tDuration = useTranslations("institutions.demoDuration");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const create = useCreateDemo(submitRequest);
  const [step, setStep] = useState<Step>("form");
  const [credentials, setCredentials] = useState<DemoCredentials | null>(null);

  const form = useForm<NewDemoInput>({ resolver: zodResolver(newDemoSchema), defaultValues: { ...EMPTY, ...(initial ?? readDraft()) } });

  // Önceden doldurulmuş açılış (CRM adayı): her açılışta formu adayın güncel bilgisiyle başlat.
  const initialKey = open && initial ? JSON.stringify(initial) : null;
  useEffect(() => {
    if (initialKey) form.reset({ ...EMPTY, ...(JSON.parse(initialKey) as Partial<NewDemoInput>) });
  }, [initialKey, form]);

  // Taslağı sakla (adaydan açılışta saklanmaz: form adayın bilgisiyle dolar).
  const watched = useWatch({ control: form.control });
  useEffect(() => {
    if (!initial && step !== "done") writeDraft({ ...EMPTY, ...watched });
  }, [watched, initial, step]);

  const close = (next: boolean) => {
    if (!next && create.isPending) return;
    onOpenChange(next);
    // Kapatınca yazılanlar KALIR; yalnız demo açıldıysa (ya da adaydan açılışta) temizlenir.
    if (!next && (step === "done" || initial)) {
      writeDraft(null);
      setTimeout(() => {
        form.reset(EMPTY);
        create.reset();
        setStep("form");
        setCredentials(null);
      }, 200);
    }
  };

  const submit = () => {
    create.mutate(form.getValues(), {
      onSuccess: (data) => {
        setCredentials(data);
        setStep("done");
        writeDraft(null);
        onCreated?.(data);
      },
      onError: (err) => {
        const code = apiErrorCode(err);
        if (code === "EMAIL_TAKEN") form.setError("contactEmail", { message: t("emailTaken") });
        if (code === "INSTITUTION_NAME_TAKEN") form.setError("institutionName", { message: t("nameTaken") });
        if (applyServerFieldErrors(form, err) || code === "EMAIL_TAKEN" || code === "INSTITUTION_NAME_TAKEN") {
          setStep("form");
        }
      },
    });
  };

  const values = { ...EMPTY, ...useWatch({ control: form.control }) };
  const today = todayIso();

  return (
    // modal={false} + overlay yok: panel açıkken sayfadaki bilgi seçilip kopyalanabilir, dışarı tıklamak paneli kapatmaz.
    <SidePanel open={open} onOpenChange={close} modal={false}>
      <SidePanelContent
        size="lg"
        overlay={false}
        onInteractOutside={(e) => e.preventDefault()}
        onFocusOutside={(e) => e.preventDefault()}
      >
        <SidePanelHeader>
          <SidePanelTitle className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-primary" />
            {step === "done" ? t("doneTitle") : t("title")}
          </SidePanelTitle>
          <SidePanelDescription>
            {step === "done" ? t("doneDescription") : (description ?? t("description"))}
          </SidePanelDescription>
        </SidePanelHeader>

        {step === "form" ? (
          <Form {...form}>
            <form id="new-demo-form" className="space-y-4" noValidate onSubmit={form.handleSubmit(() => setStep("review"))}>
              <TextField name="institutionName" label={t("institutionName")} placeholder={t("institutionNamePlaceholder")} />
              <ChoiceField<"yks" | "lgs">
                name="program"
                label={t("program")}
                options={[
                  { value: "yks", label: PROGRAM_LABEL.yks },
                  { value: "lgs", label: PROGRAM_LABEL.lgs },
                ]}
              />
              <ContactFields />
              <DemoEndField startsOn={today} />
              <p className="text-xs text-muted-foreground">{t("rulesHint")}</p>
            </form>
          </Form>
        ) : null}

        {step === "review" ? (
          <div className="space-y-4">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border border-border bg-muted/30 p-4 text-sm">
              <dt className="text-muted-foreground">{t("institutionName")}</dt>
              <dd className="font-medium">
                {values.institutionName.trim()} · {PROGRAM_LABEL[values.program]}
              </dd>
              <dt className="text-muted-foreground">{t("contact")}</dt>
              <dd>{values.contactName.trim()}</dd>
              <dt className="text-muted-foreground">{t("phone")}</dt>
              <dd>{formatPhone(normalizeTrPhone(values.contactPhone))}</dd>
              <dt className="text-muted-foreground">{t("login")}</dt>
              <dd className="font-medium">{values.contactEmail.trim().toLowerCase()}</dd>
              <dt className="text-muted-foreground">{tDuration("label")}</dt>
              <dd>
                {isValidDemoEnd(today, values.demoEndsOn)
                  ? tDuration("review", {
                      start: formatDate(today),
                      end: formatDate(values.demoEndsOn),
                      days: demoLengthDays(today, values.demoEndsOn),
                    })
                  : "—"}
              </dd>
            </dl>
            <ul className="space-y-1 text-xs text-muted-foreground">
              <li>• {t("willCreateInstitution")}</li>
              <li>• {t("willCreateAdmin")}</li>
              <li>• {t("willNotDeactivate")}</li>
            </ul>
            {create.isError ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{errorMessage(create.error)}</AlertDescription>
              </Alert>
            ) : null}
          </div>
        ) : null}

        {step === "done" && credentials ? <CredentialsPanel credentials={credentials} /> : null}

        <SidePanelFooter>
          {step === "form" ? (
            <>
              <Button variant="outline" onClick={() => close(false)}>
                {tCommon("cancel")}
              </Button>
              <Button type="submit" form="new-demo-form">
                {t("continue")}
              </Button>
            </>
          ) : null}
          {step === "review" ? (
            <>
              <Button variant="outline" onClick={() => setStep("form")} disabled={create.isPending}>
                <ArrowLeft />
                {tCommon("back")}
              </Button>
              <Button onClick={submit} disabled={create.isPending} aria-busy={create.isPending}>
                {create.isPending ? <Loader2 className="animate-spin" /> : <FlaskConical />}
                {create.isPending ? t("creating") : t("confirm")}
              </Button>
            </>
          ) : null}
          {step === "done" && credentials ? (
            <>
              <Link
                href={`/institutions/${credentials.institutionId}`}
                onClick={() => close(false)}
                className={buttonVariants({ variant: "outline" })}
              >
                <ExternalLink />
                {t("openInstitution")}
              </Link>
              <Button onClick={() => close(false)}>{tCommon("close")}</Button>
            </>
          ) : null}
        </SidePanelFooter>
      </SidePanelContent>
    </SidePanel>
  );
}
