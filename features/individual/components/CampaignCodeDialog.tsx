"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertCircle, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api/client";
import { CAMPAIGN_OWNER_TYPES, normalizeCampaignCode, type CampaignOwnerType } from "@/lib/domain/individual/campaign-codes";
import { CAMPAIGN_TEXT_MAX, campaignCodeCreateSchema } from "@/lib/domain/individual/schemas";
import { todayIso } from "@/lib/domain/institutions/rules";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { useCreateCampaignCode } from "../mutations";

type Field = "code" | "name" | "ownerName" | "ownerType" | "lastValidDay";
const FIELD_ORDER: Field[] = ["code", "name", "ownerName", "ownerType", "lastValidDay"];

interface FormState {
  code: string;
  name: string;
  ownerName: string;
  ownerType: CampaignOwnerType | "";
  lastValidDay: string;
}

const blank = (): FormState => ({ code: "", name: "", ownerName: "", ownerType: "", lastValidDay: "" });

const isField = (key: string): key is Field => (FIELD_ORDER as string[]).includes(key);

/**
 * Yeni kampanya kodu (her açılışta yeni `key` ile bağlanır: form açılışta sıfırlanır). Kural sunucuyla aynı şema
 * (`campaignCodeCreateSchema`): kod kanonik biçime iner (" acı-2027 " → ACI2027), sınıf koduna benzeyen kod reddedilir,
 * son gün isteğe bağlı ve geçmiş olamaz. Hatalı gönderimde ilk hatalı alana odaklanılır (ekran okuyucu hatayı okur).
 */
export function CampaignCodeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("individual.campaignCodes.form");
  const tOwner = useTranslations("individual.ownerTypes");
  const tCommon = useTranslations("common");
  const errorText = useApiErrorMessage();
  const create = useCreateCampaignCode();
  const [form, setForm] = useState<FormState>(blank);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [serverError, setServerError] = useState<unknown>(null);
  const refs = useRef<Partial<Record<Field, HTMLInputElement | HTMLButtonElement | null>>>({});
  const today = todayIso();
  const preview = normalizeCampaignCode(form.code);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    // Düzeltilen alanın hatası kalkar (yeniden gönderimde yine denetlenir).
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const showErrors = (next: Partial<Record<Field, string>>) => {
    setErrors(next);
    const first = FIELD_ORDER.find((f) => next[f]);
    if (first) requestAnimationFrame(() => refs.current[first]?.focus());
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const parsed = campaignCodeCreateSchema(today).safeParse(form);
    if (!parsed.success) {
      const next: Partial<Record<Field, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (isField(key)) next[key] ??= issue.message;
      }
      showErrors(next);
      return;
    }
    setErrors({});
    create.mutate(parsed.data, {
      onSuccess: () => {
        toast.success(t("created"));
        onOpenChange(false);
      },
      onError: (err) => {
        if (err instanceof ApiError && err.code === "CAMPAIGN_CODE_TAKEN") {
          showErrors({ code: errorText(err) });
          return;
        }
        if (err instanceof ApiError && err.code === "VALIDATION" && err.fields) {
          const next: Partial<Record<Field, string>> = {};
          for (const [key, message] of Object.entries(err.fields)) if (isField(key)) next[key] = message;
          if (Object.keys(next).length > 0) {
            showErrors(next);
            return;
          }
        }
        setServerError(err);
      },
    });
  };

  const pending = create.isPending;
  const errorId = (field: Field) => `cc-${field}-error`;
  const a11y = (field: Field) => ({
    "aria-invalid": errors[field] ? true : false,
    // Hata metni yalnız görünürken bağlanır (gizli metin de okunurdu).
    "aria-describedby": errors[field] ? errorId(field) : undefined,
  });
  const fieldError = (field: Field) =>
    errors[field] ? (
      <p id={errorId(field)} className="text-xs text-destructive">
        {errors[field]}
      </p>
    ) : null;

  return (
    <Dialog open={open} onOpenChange={(next) => (pending ? undefined : onOpenChange(next))}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <form id="campaign-code-form" className="space-y-4" noValidate onSubmit={submit}>
          <div className="space-y-1.5">
            <Label htmlFor="cc-code">{t("code")}</Label>
            <Input
              id="cc-code"
              ref={(el) => {
                refs.current.code = el;
              }}
              value={form.code}
              maxLength={40}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              placeholder="ACI2027"
              onChange={(e) => set("code", e.target.value)}
              {...a11y("code")}
            />
            {fieldError("code")}
            <p className="text-xs text-muted-foreground">
              {preview && preview !== form.code ? t("codePreview", { code: preview }) : t("codeHelp")}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cc-name">{t("name")}</Label>
            <Input
              id="cc-name"
              ref={(el) => {
                refs.current.name = el;
              }}
              value={form.name}
              maxLength={CAMPAIGN_TEXT_MAX}
              placeholder={t("namePlaceholder")}
              onChange={(e) => set("name", e.target.value)}
              {...a11y("name")}
            />
            {fieldError("name")}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cc-owner">{t("ownerName")}</Label>
              <Input
                id="cc-owner"
                ref={(el) => {
                  refs.current.ownerName = el;
                }}
                value={form.ownerName}
                maxLength={CAMPAIGN_TEXT_MAX}
                placeholder={t("ownerNamePlaceholder")}
                onChange={(e) => set("ownerName", e.target.value)}
                {...a11y("ownerName")}
              />
              {fieldError("ownerName")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cc-owner-type">{t("ownerType")}</Label>
              <Select value={form.ownerType} onValueChange={(v) => set("ownerType", v as CampaignOwnerType)}>
                <SelectTrigger
                  id="cc-owner-type"
                  ref={(el) => {
                    refs.current.ownerType = el;
                  }}
                  {...a11y("ownerType")}
                >
                  <SelectValue placeholder={t("ownerTypePlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {CAMPAIGN_OWNER_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {tOwner(type)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldError("ownerType")}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cc-last-day">{t("lastValidDay")}</Label>
            <Input
              id="cc-last-day"
              ref={(el) => {
                refs.current.lastValidDay = el;
              }}
              type="date"
              value={form.lastValidDay}
              min={today}
              className="sm:max-w-56"
              onChange={(e) => set("lastValidDay", e.target.value)}
              {...a11y("lastValidDay")}
            />
            {fieldError("lastValidDay")}
            <p className="text-xs text-muted-foreground">{t("lastValidDayHelp")}</p>
          </div>
        </form>
        {serverError ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{errorText(serverError)}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="campaign-code-form" disabled={pending} aria-busy={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {t("submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
