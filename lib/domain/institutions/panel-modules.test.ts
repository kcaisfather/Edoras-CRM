import { describe, expect, it } from "vitest";
import {
  demoPanelModuleKeys,
  isPanelModuleEnableBlocked,
  isShowcaseInstitutionName,
  mergePanelModules,
  panelModuleToggleSchema,
  type PanelModuleCatalogRow,
} from "./panel-modules";

const ACCOUNTING: PanelModuleCatalogRow = {
  key: "accounting",
  label: "Muhasebe",
  description: "Taksit planı, tahsilat, makbuz",
  default_enabled: false,
  sort_order: 100,
};

describe("mergePanelModules", () => {
  it("kurum satırı yoksa katalog varsayılanı geçerli", () => {
    const [m] = mergePanelModules([ACCOUNTING], []);
    expect(m).toMatchObject({ key: "accounting", enabled: false, isDefault: true, defaultEnabled: false, updatedAt: null });
  });

  it("kurum satırı varsayılanı ezer", () => {
    const [m] = mergePanelModules(
      [ACCOUNTING],
      [{ module_key: "accounting", enabled: true, updated_at: "2026-10-08T12:44:56Z", updated_by: "crm:Ayşe" }]
    );
    expect(m).toMatchObject({ enabled: true, isDefault: false, updatedAt: "2026-10-08T12:44:56Z" });
  });

  it("açık varsayılanlı modül kurumda kapatılabilir", () => {
    const [m] = mergePanelModules(
      [{ ...ACCOUNTING, default_enabled: true }],
      [{ module_key: "accounting", enabled: false, updated_at: null, updated_by: null }]
    );
    expect(m.enabled).toBe(false);
    expect(m.isDefault).toBe(false);
  });

  it("katalog sırası korunur, katalogda olmayan satır gösterilmez", () => {
    const list = mergePanelModules(
      [ACCOUNTING, { key: "crm", label: "Ön kayıt", description: null, default_enabled: null, sort_order: 10 }],
      [{ module_key: "silinmis", enabled: true, updated_at: null, updated_by: null }]
    );
    expect(list.map((m) => m.key)).toEqual(["crm", "accounting"]);
    expect(list[0].enabled).toBe(false);
  });
});

describe("demoPanelModuleKeys", () => {
  it("kapalı gelen modülleri açar; varsayılanı açık olana satır yazmaz, hariç tutulanı açmaz", () => {
    const row = (key: string, default_enabled: boolean | null) => ({ key, default_enabled });
    expect(
      demoPanelModuleKeys([
        row("accounting", false),
        row("guidance", true),
        row("mini_test", null),
        row("question_solver", false),
        row("duel_open", false),
        row("ai_coach_school", false),
        row("premium_offer", false),
      ])
    ).toEqual(["accounting", "mini_test"]);
  });
});

describe("panelModuleToggleSchema", () => {
  it("geçerli anahtar ve boolean", () => {
    expect(panelModuleToggleSchema.parse({ key: "accounting", enabled: true })).toEqual({ key: "accounting", enabled: true });
  });

  it("anahtar biçimi ve boolean zorunlu", () => {
    expect(panelModuleToggleSchema.safeParse({ key: "Muhasebe!", enabled: true }).success).toBe(false);
    expect(panelModuleToggleSchema.safeParse({ key: "accounting", enabled: "true" }).success).toBe(false);
  });
});

describe("isPanelModuleEnableBlocked (denetim 10.12 D12)", () => {
  it("soru çözücü ve kurumlar arası düello gerçek kurumda açılamaz", () => {
    expect(isPanelModuleEnableBlocked("question_solver", true, "Bakırköy Açı Koleji")).toBe(true);
    expect(isPanelModuleEnableBlocked("duel_open", true, "Yeşilyurt Dershanesi")).toBe(true);
  });
  it("sunum kurumunda açılır, kapatmak her yerde serbest", () => {
    expect(isPanelModuleEnableBlocked("question_solver", true, "SUNUM - YKS Demo Koleji")).toBe(false);
    expect(isPanelModuleEnableBlocked("duel_open", true, "SUNUM - LGS Demo Ortaokulu")).toBe(false);
    expect(isPanelModuleEnableBlocked("question_solver", false, "Bakırköy Açı Koleji")).toBe(false);
  });
  it("diğer modüller etkilenmez", () => {
    expect(isPanelModuleEnableBlocked("accounting", true, "Bakırköy Açı Koleji")).toBe(false);
  });
  it("adın içinde geçen SUNUM sayılmaz, önek olmalı", () => {
    expect(isShowcaseInstitutionName("Kolej SUNUM")).toBe(false);
    expect(isShowcaseInstitutionName(null)).toBe(false);
  });
});
