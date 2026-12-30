"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import {
  Building2,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChartPie,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  DollarSign,
  FileText,
  HeartHandshake,
  History,
  LayoutDashboard,
  ListTodo,
  Megaphone,
  Ticket,
  TrendingUp,
  Trophy,
  Wallet,
  MessageSquareHeart,
  Snowflake,
  LifeBuoy,
  NotebookPen,
  SquareKanban,
  Users,
  School,
  Cpu,
  UserSearch,
  GraduationCap,
  Workflow,
} from "lucide-react";
import { useCurrentUser, usePermissions } from "@/features/auth";
import { useInstitutionAlerts } from "@/features/institutions";
import { useDueTaskCount } from "@/features/tasks";
import { filterNavGroups } from "@/lib/permissions";

export type NavTranslationKey =
  | "dashboard"
  | "institutions"
  | "crmLeads"
  | "crmTasks"
  | "crmColdLists"
  | "crmSurveys"
  | "crmTickets"
  | "crmAnalytics"
  | "crmPerformance"
  | "crmRules"
  | "growthCustomers"
  | "growthAnalytics"
  | "paymentHistory"
  | "salesInvoices"
  | "activityHistory"
  | "costs"
  | "questionPool"
  | "flashcardPool"
  | "individualCampaignCodes"
  | "individualDailyReport"
  | "individualGrowth"
  | "individualChannelReport"
  | "individualWebPayments"
  | "individualUsers"
  | "individualSchoolReports"
  | "individualAiCost"
  | "individualSchoolAiCoach"
  | "managementTasks"
  | "managementNetwork"
  | "managementMeetings";

export interface NavItem {
  /** Sorgu dizesi içerebilir; aktiflik yalnız yol kısmına bakar. */
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  translationKey: NavTranslationKey;
  /** Yalnız ADMIN rolü. */
  adminOnly?: boolean;
}

export type NavGroupKey =
  | "main"
  | "crm"
  | "management"
  | "customers"
  | "individual"
  | "sales"
  | "analysis"
  | "activity"
  | "operations";

export interface NavGroup {
  key: NavGroupKey;
  /** Bölüm başlığı; ana grupta başlık yok. */
  labelKey?:
    | "sidebarCrm"
    | "sidebarManagement"
    | "sidebarCustomers"
    | "sidebarIndividual"
    | "sidebarSales"
    | "sidebarAnalysis"
    | "sidebarActivity"
    | "sidebarOperations";
  items: NavItem[];
}

/**
 * Menü. DeepSportAdmin'den modül taşındıkça gruplar buraya eklenir (CRM, Satış & Fatura, Analiz…).
 * Görünürlük `useVisibleNavGroups` ile role göre süzülür — masaüstü, mobil ve komut paleti tek kaynak.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    key: "main",
    items: [{ href: "/dashboard", icon: LayoutDashboard, translationKey: "dashboard" }],
  },
  {
    // CRM: adaylar, Görevlerim, soğuk listeler ve anketler (DeepSport ile aynı sıra; her iki rol de görür).
    key: "crm",
    labelKey: "sidebarCrm",
    items: [
      { href: "/crm", icon: ClipboardList, translationKey: "crmLeads" },
      { href: "/crm/tasks", icon: ListTodo, translationKey: "crmTasks" },
      { href: "/crm/cold-lists", icon: Snowflake, translationKey: "crmColdLists" },
      { href: "/crm/surveys", icon: MessageSquareHeart, translationKey: "crmSurveys" },
      { href: "/crm/tickets", icon: LifeBuoy, translationKey: "crmTickets" },
    ],
  },
  {
    // Yönetim (2026-10-14): KCA Panel (kca-panel.vercel.app) ile ortak veri — görevler, toplantı notları, network KCA
    // Panel'in Turso veritabanından, YALNIZ Edoras etiketli. Her rol görür; ne göreceğini kişinin bağladığı KCA Panel
    // hesabının yetkisi belirler (lib/server/kca.ts). Menüde CRM grubunun altında (kurucu isteği, 2026-10-14).
    key: "management",
    labelKey: "sidebarManagement",
    items: [
      { href: "/management/tasks", icon: SquareKanban, translationKey: "managementTasks" },
      { href: "/management/network", icon: Users, translationKey: "managementNetwork" },
      { href: "/management/meetings", icon: NotebookPen, translationKey: "managementMeetings" },
    ],
  },
  {
    key: "customers",
    labelKey: "sidebarCustomers",
    items: [
      { href: "/institutions", icon: Building2, translationKey: "institutions" },
      // Tek sayfa: kullanan / kullanmayan, Süresi Dolacaklar, Sadık (en aktif kurumlar) ve segmentler sekmelerde.
      { href: "/growth/customers", icon: HeartHandshake, translationKey: "growthCustomers" },
    ],
  },
  {
    // Bireysel (B2C, görev 93): kampanya kodları (Edoras `campaign_codes`'a yazar) + kanal raporu (kayıtları kim getirdi).
    // Yalnız ADMIN (yollar CRM_AGENT_PATHS'te yok; uçlar da ADMIN ister). B2C'nin diğer CRM ekranları da bu gruba girer.
    key: "individual",
    labelKey: "sidebarIndividual",
    items: [
      // Günlük rapor: gün gün kayıt / kullanım / AI Koç + o gün kayıt olanların adı → yalnız ADMIN.
      { href: "/individual/daily-report", icon: CalendarDays, translationKey: "individualDailyReport", adminOnly: true },
      // Büyüme: kayıt hunisi, reklam harcaması ve bütçe önerisi → yalnız ADMIN.
      { href: "/individual/growth", icon: TrendingUp, translationKey: "individualGrowth", adminOnly: true },
      { href: "/individual/campaign-codes", icon: Ticket, translationKey: "individualCampaignCodes", adminOnly: true },
      { href: "/individual/channel-report", icon: Megaphone, translationKey: "individualChannelReport", adminOnly: true },
      // AI Koç web ödemeleri (Edoras 420): ödeyenin kişisel verisi + tutar + iade işareti → yalnız ADMIN.
      { href: "/individual/web-payments", icon: Wallet, translationKey: "individualWebPayments", adminOnly: true },
      // Kullanıcı ara (G9): tek bireysel hesabın kartı + "Mağazadan yeniden çek" / "Hesabı sil" → yalnız ADMIN.
      { href: "/individual/users", icon: UserSearch, translationKey: "individualUsers", adminOnly: true },
      // Okul raporları (görev 127): Türkiye geneli deneme okul/kurum raporu PDF + okul adı birleştirme → yalnız ADMIN.
      { href: "/individual/school-reports", icon: School, translationKey: "individualSchoolReports", adminOnly: true },
      // Yapay zekâ maliyeti (görev 96): kişi başı aylık maliyet, kişi adı taşır → yalnız ADMIN.
      { href: "/individual/ai-cost", icon: Cpu, translationKey: "individualAiCost", adminOnly: true },
      // "Kurum öder" AI Koç (görev 92, Edoras 448): kurum başı aylık sayım + fatura tutarı → yalnız ADMIN.
      { href: "/individual/school-ai-coach", icon: GraduationCap, translationKey: "individualSchoolAiCoach", adminOnly: true },
    ],
  },
  {
    // Satış & Fatura: tüm kurumların ödemeleri ve faturalar (tutar içerir → yalnız ADMIN; yollar CRM_AGENT_PATHS'te de yok).
    key: "sales",
    labelKey: "sidebarSales",
    items: [
      { href: "/payment-history", icon: CreditCard, translationKey: "paymentHistory", adminOnly: true },
      { href: "/sales/invoices", icon: FileText, translationKey: "salesInvoices", adminOnly: true },
    ],
  },
  {
    // Analiz: operasyon ekranlarından ayrılan analiz görünümleri (satış hunisi ve satış kırılımları). Kurallar
    // DeepSport'taki gibi burada; CRM_AGENT görmez (CRM_AGENT_DENIED_PATHS).
    key: "analysis",
    labelKey: "sidebarAnalysis",
    items: [
      { href: "/crm/analytics", icon: ChartNoAxesColumnIncreasing, translationKey: "crmAnalytics" },
      // Satış performansı: ADMIN herkesi, CRM_AGENT yalnız kendi satırını görür (tutarlar sunucuda boşaltılır).
      { href: "/crm/performance", icon: Trophy, translationKey: "crmPerformance" },
      { href: "/growth/analytics", icon: ChartPie, translationKey: "growthAnalytics" },
      { href: "/crm/rules", icon: Workflow, translationKey: "crmRules" },
    ],
  },
  {
    // Aktivite (DeepSport ile aynı grup): Kurum etkinliği + CRM işlem kaydı. Yalnız ADMIN (yol CRM_AGENT_PATHS'te yok).
    key: "activity",
    labelKey: "sidebarActivity",
    items: [{ href: "/activity-history", icon: History, translationKey: "activityHistory", adminOnly: true }],
  },
  {
    // Operasyon (DeepSport ile aynı grup): Maliyetler — finansal veri, yalnız ADMIN.
    key: "operations",
    labelKey: "sidebarOperations",
    items: [
      { href: "/costs", icon: DollarSign, translationKey: "costs", adminOnly: true },
      // Gece üretilen soruların onayı (AIG + LLM); yalnız ADMIN (uç ve sayfa da ADMIN ister).
      { href: "/question-pool", icon: ClipboardCheck, translationKey: "questionPool", adminOnly: true },
      // Gece üretilen bilgi kartı destelerinin onayı (MEB ders kitabından); yalnız ADMIN.
      { href: "/flashcard-pool", icon: ClipboardCheck, translationKey: "flashcardPool", adminOnly: true },
    ],
  },
];

export function useVisibleNavGroups(): NavGroup[] {
  const { data: currentUser } = useCurrentUser();
  const { canAccessPath } = usePermissions();
  return filterNavGroups<NavItem, NavGroup>(NAV_GROUPS, {
    isAdmin: currentUser?.role === "ADMIN",
    canAccessPath,
  });
}

/** Alt rotaları olan ama kendisi ayrı bir menü öğesi olan kökler yalnız tam eşleşmede aktif sayılır. */
const EXACT_MATCH_HREFS = new Set(["/dashboard", "/crm"]);

export function isNavActive(pathname: string | null | undefined, href: string) {
  if (!pathname) return false;
  const path = href.split("?")[0];
  return pathname === path || (!EXACT_MATCH_HREFS.has(path) && pathname.startsWith(path + "/"));
}

/**
 * Menü rozetleri (href → sayı ve erişilebilir etiket). Kurumlar: süresi dolmuş demo + bitmiş lisans
 * (aksiyon bekleyenler). Görevlerim: bugün vadeli + gecikmiş açık görev (sunucu sayar). Sayı 0 ise rozet çizilmez.
 */
export function useNavBadges(): Record<string, { count: number; label: string }> {
  const t = useTranslations("navigation");
  const alerts = useInstitutionAlerts();
  const dueTasks = useDueTaskCount();
  return useMemo(() => {
    const out: Record<string, { count: number; label: string }> = {};
    if (alerts > 0) out["/institutions"] = { count: alerts, label: t("institutionsAlertBadge", { count: alerts }) };
    if (dueTasks > 0) out["/crm/tasks"] = { count: dueTasks, label: t("crmTasksDueBadge", { count: dueTasks }) };
    return out;
  }, [alerts, dueTasks, t]);
}
