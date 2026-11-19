import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";
import { WebPaymentsPage } from "@/features/individual";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("individualWebPayments"), description: t("individualWebPaymentsDescription") };
}

export default function Page() {
  return (
    <div className="container mx-auto p-6">
      {/* Ay ve durum süzgeci URL'de (useSearchParams) — istemcide çözülür. */}
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
        <WebPaymentsPage />
      </Suspense>
    </div>
  );
}
