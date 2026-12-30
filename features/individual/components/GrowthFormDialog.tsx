"use client";

import { useTranslations } from "next-intl";
import { AlertCircle, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";

export const GROWTH_TEXTAREA =
  "flex min-h-[72px] w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 md:text-sm";

/** Şema / sunucu hatası → alan adı → mesaj (ilk mesaj kazanır). */
export function fieldErrors(issues: readonly { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) out[String(issue.path[0] ?? "_")] ??= issue.message;
  return out;
}

export const serverFieldErrors = (err: unknown): Record<string, string> =>
  err instanceof ApiError && err.code === "VALIDATION" ? (err.fields ?? {}) : {};

/** Büyüme pencerelerinin ortak kabı: başlık, form, sunucu hatası, Vazgeç / Kaydet. Yalnız açıkken bağlanır. */
export function GrowthFormDialog({
  formId,
  title,
  description,
  submitLabel,
  pending,
  disabled = false,
  error,
  onSubmit,
  onClose,
  children,
}: {
  formId: string;
  title: string;
  description?: string;
  submitLabel: string;
  pending: boolean;
  disabled?: boolean;
  error: unknown;
  onSubmit: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const tCommon = useTranslations("common");
  const errorText = useApiErrorMessage();
  return (
    <Dialog open onOpenChange={(next) => (next || pending ? undefined : onClose())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" {...(description ? {} : { "aria-describedby": undefined })}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <form
          id={formId}
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {children}
        </form>
        {error ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{errorText(error)}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form={formId} disabled={pending || disabled} aria-busy={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Etiket + alan + hata / yardım metni. `children`'a erişilebilirlik öznitelikleri verilir. */
export function GrowthField({
  id,
  label,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  error?: string;
  children: (a11y: { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined }) => React.ReactNode;
}) {
  const noteId = `${id}-note`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": error || help ? noteId : undefined })}
      {error || help ? (
        <p id={noteId} className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {error ?? help}
        </p>
      ) : null}
    </div>
  );
}
