"use client";

import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { Link } from "@/lib/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth";

/**
 * Bireysel bölümü yetki kapısı (CostsAccessGuard deseni): yalnız ADMIN. Yol CRM_AGENT_PATHS'te değildir (rota koruması
 * yönlendirir); bu ikinci savunma hattı, uçlar da CRM_AGENT'a 403 döner. Yetkisiz kullanıcı için istek atılmaz.
 */
export function IndividualAccessGuard({ children }: { children: React.ReactNode }) {
  const t = useTranslations("individual.guard");
  const { isLoading, isAdmin, homePath } = usePermissions();

  if (isLoading) return <Skeleton className="h-64 w-full rounded-2xl" />;
  if (!isAdmin) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
        <Lock className="h-8 w-8 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("adminRequired")}</p>
        <Link href={homePath} className={buttonVariants({ variant: "outline" })}>
          {t("back")}
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}
