import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SchoolReportsPage } from "@/features/individual";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("individualSchoolReports"), description: t("individualSchoolReportsDescription") };
}

export default function Page() {
  return (
    <div className="container mx-auto p-6">
      <SchoolReportsPage />
    </div>
  );
}
