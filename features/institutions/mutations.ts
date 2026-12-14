"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  BillingInput,
  ContactInput,
  ConvertInput,
  DemoEditInput,
  EnrollInput,
  LicenseEditInput,
  LicenseListPriceInput,
  NewDemoInput,
  PaymentInput,
  RenewInput,
} from "@/lib/domain/institutions/schemas";
import type { PanelModuleToggleInput } from "@/lib/domain/institutions/panel-modules";
import type { SchoolAiCoachSeatLimitInput } from "@/lib/domain/individual/school-ai-coach";
import type { MessagingSettingToggleInput, TeacherMessagingScopeInput } from "@/lib/domain/institutions/messaging-permissions";
import type { PrivateLessonCountingInput } from "@/lib/domain/institutions/private-lesson-counting";
import type { DemoCredentials } from "@/lib/domain/institutions/types";
import { institutionsApi } from "./api";
import { institutionKeys } from "./queries";

/** Kurum yazımlarından sonra liste ve (varsa) ayrıntı tazelenir. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return (id?: string) => {
    void queryClient.invalidateQueries({ queryKey: institutionKeys.list() });
    if (id) void queryClient.invalidateQueries({ queryKey: institutionKeys.detail(id) });
  };
}

/**
 * Lisans bedeli / ödeme düzeltmesi CRM'deki satış · tahsilat · açık bakiyeyi (aday satış tutarı tetikleyiciyle
 * düzelir) ve Ödeme Geçmişi'ni de değiştirir. Kök anahtarlar elle yazıldı: features/crm bu modülü içe aktarır,
 * oradan almak döngü kurar (crmKeys.all = ["crm"], salesKeys.all = ["sales"]).
 */
function useInvalidateSales() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  return (id: string) => {
    invalidate(id);
    void queryClient.invalidateQueries({ queryKey: ["crm"] });
    void queryClient.invalidateQueries({ queryKey: ["sales"] });
  };
}

/**
 * Yeni demo. `submit` verilirse istek onunla atılır (ör. CRM adayından demo: POST /api/crm/leads/[id]/demo —
 * aynı form, aday bağlantısı sunucuda aynı geri alma zincirinde).
 */
export function useCreateDemo(submit?: (input: NewDemoInput) => Promise<DemoCredentials>) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: NewDemoInput) => (submit ?? institutionsApi.createDemo)(input),
    onSuccess: () => invalidate(),
  });
}

export function useEnrollInstitution(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: EnrollInput) => institutionsApi.enroll(id, input),
    onSuccess: () => invalidate(id),
  });
}

export function useConvertToPaid(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: ConvertInput) => institutionsApi.convert(id, input),
    onSuccess: () => invalidate(id),
  });
}

export function useRenewLicense(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: RenewInput) => institutionsApi.renew(id, input),
    onSuccess: () => invalidate(id),
  });
}

export function useUpdateContact(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: ContactInput) => institutionsApi.updateContact(id, input),
    onSuccess: () => invalidate(id),
  });
}

export function useUpdateBilling(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: BillingInput) => institutionsApi.updateBilling(id, input),
    onSuccess: () => invalidate(id),
  });
}

export function useRecordPayment(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: PaymentInput) => institutionsApi.recordPayment(id, input),
    onSuccess: () => invalidate(id),
  });
}

export function useUpdateLicense(id: string) {
  const invalidate = useInvalidateSales();
  return useMutation({
    mutationFn: ({ licenseId, input }: { licenseId: string; input: LicenseEditInput }) => institutionsApi.updateLicense(id, licenseId, input),
    onSuccess: () => invalidate(id),
  });
}

export function useUpdatePayment(id: string) {
  const invalidate = useInvalidateSales();
  return useMutation({
    mutationFn: ({ paymentId, input }: { paymentId: string; input: PaymentInput }) => institutionsApi.updatePayment(id, paymentId, input),
    onSuccess: () => invalidate(id),
  });
}

export function useDeletePayment(id: string) {
  const invalidate = useInvalidateSales();
  return useMutation({
    mutationFn: (paymentId: string) => institutionsApi.deletePayment(id, paymentId),
    onSuccess: () => invalidate(id),
  });
}

/**
 * Açık demonun bitişi (ADMIN). Demo bitişi CRM adayının demo sinyalini, "Demo bitiyor" / "Süresi doldu" görevlerini
 * (["crm", "tasks"]) ve bildirimleri de değiştirir; kök anahtarlar elle (features/crm bu modülü içe aktarır).
 */
export function useUpdateDemoEnd(id: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: DemoEditInput) => institutionsApi.updateDemoEnd(id, input),
    onSuccess: () => {
      invalidate(id);
      void queryClient.invalidateQueries({ queryKey: ["crm"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

export function useUpdateLicensePricing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LicenseListPriceInput) => institutionsApi.updateLicensePricing(input),
    onSuccess: (data) => queryClient.setQueryData(institutionKeys.licensePricing(), data),
  });
}

/** Panel modülünü aç / kapat (yalnız ADMIN). Sunucu güncel listeyi döndürür → önbelleğe doğrudan yazılır. */
export function useSetPanelModule(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PanelModuleToggleInput) => institutionsApi.setPanelModule(id, input),
    onSuccess: (modules) => {
      queryClient.setQueryData(institutionKeys.panelModules(id), modules);
      // Mesajlaşma modülü açılıp kapanınca yetki kartı da tazelenir (kapalıyken uç boş liste döner).
      void queryClient.invalidateQueries({ queryKey: institutionKeys.messaging(id) });
    },
  });
}

/** "Kurum öder" AI Koç koltuk sayısı (yalnız ADMIN). Sunucu güncel durumu döndürür → önbelleğe doğrudan yazılır. */
export function useSetSchoolAiCoachSeatLimit(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SchoolAiCoachSeatLimitInput) => institutionsApi.setSchoolAiCoachSeatLimit(id, input),
    onSuccess: (seats) => queryClient.setQueryData(institutionKeys.schoolAiCoachSeats(id), seats),
  });
}

export function useSetMessagingSetting(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MessagingSettingToggleInput) => institutionsApi.setMessagingSetting(id, input),
    onSuccess: (state) => queryClient.setQueryData(institutionKeys.messaging(id), state),
  });
}

export function useSetTeacherMessagingScope(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TeacherMessagingScopeInput) => institutionsApi.setTeacherMessagingScope(id, input),
    onSuccess: (state) => queryClient.setQueryData(institutionKeys.messaging(id), state),
  });
}

/** Birebir sayım modunu değiştir (yalnız ADMIN). Sunucu güncel durumu döndürür → önbelleğe doğrudan yazılır. */
export function useSetPrivateLessonCounting(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PrivateLessonCountingInput) => institutionsApi.setPrivateLessonCounting(id, input),
    onSuccess: (state) => queryClient.setQueryData(institutionKeys.privateLessonCounting(id), state),
  });
}
