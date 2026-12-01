import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SchoolAiCoachPage } from "@/features/individual";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("individualSchoolAiCoach"), description: t("individualSchoolAiCoachDescription") };
}

export default function Page() {
  return (
    <div className="container mx-auto p-6">
      {/* Seçili ay URL'de (useSearchParams). */}
      <Suspense>
        <SchoolAiCoachPage />
      </Suspense>
    </div>
  );
}
