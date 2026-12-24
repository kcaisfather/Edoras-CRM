/**
 * Edoras panel modülleri (kurum bazında aç / kapa — ör. Muhasebe). Sözleşme edoras-admin migration 300'de:
 * `panel_modules` katalog (key, label, description, default_enabled, sort_order) + `institution_panel_modules`
 * kurum durumu (institution_id, module_key, enabled, updated_at, updated_by). CRM katalogu okur, kurum satırını
 * upsert eder; Edoras şemasına dokunmaz. Kurum satırı yoksa katalogdaki `default_enabled` geçerlidir — Edoras
 * tarafı (`utils/supabase/panel-modules.ts`) da aynı kuralla okur.
 */
import { z } from "zod";

export interface PanelModuleCatalogRow {
  key: string;
  label: string;
  description: string | null;
  default_enabled: boolean | null;
  sort_order: number | null;
}

export interface InstitutionPanelModuleRow {
  module_key: string;
  enabled: boolean | null;
  updated_at: string | null;
  updated_by: string | null;
}

export interface PanelModuleState {
  key: string;
  label: string;
  description: string | null;
  enabled: boolean;
  /** Kurum satırı yok → katalog varsayılanı geçerli. */
  isDefault: boolean;
  defaultEnabled: boolean;
  updatedAt: string | null;
}

/** Katalog sırası (`sort_order`, sonra ad); katalogda olmayan kurum satırı (silinmiş modül) gösterilmez. */
export function mergePanelModules(
  catalog: readonly PanelModuleCatalogRow[],
  rows: readonly InstitutionPanelModuleRow[]
): PanelModuleState[] {
  const byKey = new Map(rows.map((row) => [row.module_key, row]));
  return [...catalog]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.label.localeCompare(b.label, "tr"))
    .map((module) => {
      const defaultEnabled = module.default_enabled === true;
      const row = byKey.get(module.key);
      return {
        key: module.key,
        label: module.label,
        description: module.description,
        // NULL `enabled` Edoras'ta da kapalı sayılmaz → varsayılana düşer.
        enabled: row && row.enabled !== null ? row.enabled : defaultEnabled,
        isDefault: !row || row.enabled === null,
        defaultEnabled,
        updatedAt: row?.updated_at ?? null,
      };
    });
}

/** PATCH /api/institutions/{id}/modules — tek modülün durumu. */
export const panelModuleToggleSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_]+$/, "Geçersiz modül anahtarı."),
  enabled: z.boolean(),
});
export type PanelModuleToggleInput = z.input<typeof panelModuleToggleSchema>;

/**
 * GERÇEK KURUMDA AÇILMAYAN modüller (denetim 10.12 D12). Kural eskiden yalnız notlardaydı; CRM her anahtarı açabiliyordu.
 *  - `question_solver`: avukat teyidi gelene kadar yalnız sunum kurumlarında.
 *  - `duel_open`: kurumlar arası eşleşme havuzu büyüyene kadar yalnız sunum kurumlarında.
 * Sunum kurumu Edoras'ta yalnız adla ayırt edilir ("SUNUM - …"). Kapatmak her zaman serbest. Kural kalkınca anahtarı
 * listeden çıkar.
 */
export const SHOWCASE_ONLY_PANEL_MODULES: readonly string[] = ["question_solver", "duel_open"];

export function isShowcaseInstitutionName(name: string | null | undefined): boolean {
  return /^\s*SUNUM\b/i.test(name ?? "");
}

/**
 * Yeni demoda KENDİLİĞİNDEN AÇILMAYAN modüller (24.12). Kurum ürünün tamamını görsün diye demo açılırken katalogdaki
 * bütün modüller açılır; bunlar hariç:
 *  - yukarıdaki yalnız-sunum modülleri,
 *  - `ai_coach_school`: koltuk sayısı ve kurum faturasıyla açılır,
 *  - `premium_offer`: öğrenciye ücretli paket satışı; kurumun göreceği bir özellik değil.
 * Katalogda olup henüz müşteriye hazır olmayan modül buraya eklenir.
 */
export const DEMO_EXCLUDED_PANEL_MODULES: readonly string[] = [
  ...SHOWCASE_ONLY_PANEL_MODULES,
  "ai_coach_school",
  "premium_offer",
];

/** Yeni demoda satır yazılacak modüller: varsayılanı zaten açık olanlara satır gerekmez. */
export function demoPanelModuleKeys(catalog: readonly Pick<PanelModuleCatalogRow, "key" | "default_enabled">[]): string[] {
  return catalog
    .filter((module) => module.default_enabled !== true && !DEMO_EXCLUDED_PANEL_MODULES.includes(module.key))
    .map((module) => module.key);
}

export function isPanelModuleEnableBlocked(key: string, enabled: boolean, institutionName: string | null | undefined): boolean {
  return enabled && SHOWCASE_ONLY_PANEL_MODULES.includes(key) && !isShowcaseInstitutionName(institutionName);
}
