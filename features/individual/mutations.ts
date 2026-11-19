"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CampaignCodeCreateInput } from "@/lib/domain/individual/schemas";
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

/** "İade edildi olarak işaretle": liste (durum + dönem sayıları) yenilenir. */
export function useMarkWebPaymentRefunded() {
  const invalidate = useInvalidateIndividual();
  return useMutation({ mutationFn: (orderId: string) => individualApi.markWebPaymentRefunded(orderId), onSuccess: invalidate });
}
