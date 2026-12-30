"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  CampaignCodeCreateInput,
  IndividualGiftGrantInput,
  IndividualGiftRevokeInput,
  IndividualUserDeleteInput,
} from "@/lib/domain/individual/schemas";
import type {
  GrowthArmInput,
  GrowthDaysInput,
  GrowthDecisionCloseInput,
  GrowthDecisionInput,
} from "@/lib/domain/individual/growth-schemas";
import type { SchoolMergeInput } from "@/lib/domain/individual/school-reports";
import type { RefundInput } from "@/lib/domain/individual/web-payments";
import { individualApi } from "./api";
import { individualKeys } from "./queries";

/** Kod yazımı kod listesini ve kanal raporunu (kampanya adları) birlikte yeniler. */
function useInvalidateIndividual() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: individualKeys.all });
}

export function useCreateCampaignCode() {
  const invalidate = useInvalidateIndividual();
  return useMutation({ mutationFn: (input: CampaignCodeCreateInput) => individualApi.createCampaignCode(input), onSuccess: invalidate });
}

export function useSetCampaignCodeDisabled() {
  const invalidate = useInvalidateIndividual();
  return useMutation({
    mutationFn: ({ id, disabled }: { id: string; disabled: boolean }) => individualApi.setCampaignCodeDisabled(id, disabled),
    onSuccess: invalidate,
  });
}

/** İade kaydı (tam ya da kısmi): liste (durum + dönem sayıları) yenilenir. */
export function useMarkWebPaymentRefunded() {
  const invalidate = useInvalidateIndividual();
  return useMutation({
    mutationFn: ({ orderId, input }: { orderId: string; input: RefundInput }) => individualApi.markWebPaymentRefunded(orderId, input),
    // "changed" (arada başka iade) de listeyi yeniler; başarı yolu bunu zaten yapar.
    onSuccess: invalidate,
  });
}

/** "Mağazadan yeniden çek": açık kart (ve mağaza sekmesi) yeniden okunur. */
export function useResyncStoreSubscription() {
  const invalidate = useInvalidateIndividual();
  return useMutation({
    mutationFn: ({ userId, subscriptionId }: { userId: string; subscriptionId: string }) =>
      individualApi.resyncStoreSubscription(userId, subscriptionId),
    onSuccess: invalidate,
  });
}

/**
 * "Hesabı sil": diğer Bireysel listeleri yenilenir; silinen hesabın kartı yeniden ÇEKİLMEZ (ekranı çağıran temizler,
 * sonuç gcTime 0 ile önbellekten düşer).
 */
export function useDeleteIndividualUser() {
  const qc = useQueryClient();
  const usersKey = individualKeys.users()[1];
  return useMutation({
    mutationFn: ({ userId, ...input }: { userId: string } & IndividualUserDeleteInput) => individualApi.deleteUser(userId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: individualKeys.all, predicate: (query) => query.queryKey[1] !== usersKey }),
  });
}

/** "Hediye ver" (440): açık kart yeniden okunur (haklar + hediye geçmişi). */
export function useGrantGift() {
  const invalidate = useInvalidateIndividual();
  return useMutation({
    mutationFn: ({ userId, ...input }: { userId: string } & IndividualGiftGrantInput) => individualApi.grantGift(userId, input),
    onSuccess: invalidate,
  });
}

/** "Geri al" (440): açık kart yeniden okunur. */
export function useRevokeGift() {
  const invalidate = useInvalidateIndividual();
  return useMutation({
    mutationFn: ({ userId, subscriptionId, ...input }: { userId: string; subscriptionId: string } & IndividualGiftRevokeInput) =>
      individualApi.revokeGift(userId, subscriptionId, input),
    onSuccess: invalidate,
  });
}

/** Büyüme: reklam ekle (`id` null) / düzenle. Etiket değişince kayıtların kaynağı da değişir: huni birlikte yenilenir. */
export function useSaveGrowthArm() {
  const invalidate = useInvalidateIndividual();
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: GrowthArmInput }) => individualApi.saveGrowthArm(id, input),
    onSuccess: invalidate,
  });
}

export function useSaveGrowthDays() {
  const invalidate = useInvalidateIndividual();
  return useMutation({ mutationFn: (input: GrowthDaysInput) => individualApi.saveGrowthDays(input), onSuccess: invalidate });
}

export function useCreateGrowthDecision() {
  const invalidate = useInvalidateIndividual();
  return useMutation({ mutationFn: (input: GrowthDecisionInput) => individualApi.createGrowthDecision(input), onSuccess: invalidate });
}

export function useCloseGrowthDecision() {
  const invalidate = useInvalidateIndividual();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: GrowthDecisionCloseInput }) => individualApi.closeGrowthDecision(id, input),
    onSuccess: invalidate,
  });
}

/** Okul adı birleştir / geri al (görev 127): okul listesi yenilenir. */
export function useMergeSchools() {
  const invalidate = useInvalidateIndividual();
  return useMutation({ mutationFn: (input: SchoolMergeInput) => individualApi.mergeSchools(input), onSuccess: invalidate });
}
