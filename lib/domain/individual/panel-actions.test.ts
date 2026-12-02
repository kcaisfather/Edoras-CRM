import { describe, expect, it } from "vitest";
import {
  interpretDeleteAccountResponse,
  interpretStoreResyncResponse,
  STORE_NOT_CONFIGURED_MESSAGE,
  normalizeIndividualUrl,
  panelErrorText,
  parseStoreResyncBody,
} from "./panel-actions";

describe("EDORAS_INDIVIDUAL_URL", () => {
  it("sondaki / atılır; http(s) kökü olmalı", () => {
    expect(normalizeIndividualUrl(" https://bireysel.edorasapp.ai/ ")).toBe("https://bireysel.edorasapp.ai");
    expect(normalizeIndividualUrl("https://bireysel.edorasapp.ai//")).toBe("https://bireysel.edorasapp.ai");
    expect(normalizeIndividualUrl("http://localhost:3001")).toBe("http://localhost:3001");
  });
  it("boş, bozuk, başka şema, sorgu / kimlik bilgisi içeren adres → null (503)", () => {
    for (const raw of [undefined, null, "", "   ", "bireysel.edorasapp.ai", "ftp://x.ai", "https://x.ai/?a=1", "https://u:p@x.ai"]) {
      expect(normalizeIndividualUrl(raw), String(raw)).toBeNull();
    }
  });
});

describe("Mağazadan yeniden çek — yanıt", () => {
  it("200 sonuçları", () => {
    expect(interpretStoreResyncResponse(200, { result: "applied", status: "active", periodEnd: "2026-12-20T00:00:00Z", outcome: "bound" })).toEqual({
      ok: true,
      value: { result: "applied", status: "active", periodEnd: "2026-12-20T00:00:00Z", outcome: "bound" },
    });
    expect(interpretStoreResyncResponse(200, { result: "not_found" })).toEqual({ ok: true, value: { result: "not_found" } });
    expect(interpretStoreResyncResponse(200, { result: "unknown_product" })).toEqual({ ok: true, value: { result: "unknown_product" } });
    expect(parseStoreResyncBody({ result: "applied", status: "grace", periodEnd: null, outcome: "" })).toMatchObject({ periodEnd: null });
  });
  it("sözleşme dışı 200 → 500 INTERNAL", () => {
    for (const body of [null, {}, { result: "applied", status: "paused", periodEnd: null, outcome: "x" }, { result: "applied", status: "active" }]) {
      const out = interpretStoreResyncResponse(200, body);
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.error).toMatchObject({ status: 500, code: "INTERNAL" });
    }
  });
  it("403 (sır) ve 503 not_configured → 503 CONFIG_MISSING; metin geçmez", () => {
    for (const [status, body] of [
      [403, { error: "Yetkisiz" }],
      [503, { error: "Bu sunucuda mağaza bağlantısı kurulmadı.", code: "not_configured" }],
    ] as const) {
      const out = interpretStoreResyncResponse(status, body);
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.error).toMatchObject({ status: 503, code: "CONFIG_MISSING", message: null });
    }
  });
  it("404 / 400 / 502 / 500 → panelin Türkçe metni geçer", () => {
    const cases = [
      [404, "Mağaza aboneliği bulunamadı."],
      [400, "Geçersiz abonelik."],
      [502, "Mağazaya şu an ulaşılamadı. Biraz sonra yeniden dene."],
      [500, "Abonelik okunamadı."],
    ] as const;
    for (const [status, text] of cases) {
      const out = interpretStoreResyncResponse(status, { error: text });
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.error).toMatchObject({ status, code: "INDIVIDUAL_PANEL_ERROR", message: text });
    }
  });
  it("503 store_not_configured → mağaza bağlantısı metni (sunucu kurulmadı DEĞİL)", () => {
    const text = "Bu sunucuda App Store / Google Play bağlantısı henüz kurulmadı.";
    const out = interpretStoreResyncResponse(503, { error: text, code: "store_not_configured" });
    expect(!out.ok && out.error).toMatchObject({ status: 503, code: "INDIVIDUAL_PANEL_ERROR", message: text });
    const bare = interpretStoreResyncResponse(503, { code: "store_not_configured" });
    expect(!bare.ok && bare.error).toMatchObject({ status: 503, code: "INDIVIDUAL_PANEL_ERROR", message: STORE_NOT_CONFIGURED_MESSAGE });
  });
  it("metinsiz 5xx (vekil sunucu sayfası) → ulaşılamadı; tanımsız durum → 502", () => {
    const proxy = interpretStoreResyncResponse(502, null);
    expect(!proxy.ok && proxy.error).toMatchObject({ status: 502, code: "INDIVIDUAL_SERVER_UNREACHABLE" });
    const unknown503 = interpretStoreResyncResponse(503, { error: "bakım" });
    expect(!unknown503.ok && unknown503.error).toMatchObject({ status: 502, code: "INDIVIDUAL_PANEL_ERROR", message: "bakım" });
    const odd = interpretStoreResyncResponse(405, null);
    expect(!odd.ok && odd.error).toMatchObject({ status: 502, code: "INDIVIDUAL_PANEL_ERROR", message: null });
  });
  it("hata metni kırpılır, 500 karakterle sınırlanır", () => {
    expect(panelErrorText({ error: "  x  " })).toBe("x");
    expect(panelErrorText({ error: "a".repeat(900) })).toHaveLength(500);
    expect(panelErrorText({ error: 5 })).toBeNull();
    expect(panelErrorText([])).toBeNull();
  });
});

describe("Hesabı sil — yanıt", () => {
  it("200 { deleted: true }; başka gövde 500", () => {
    expect(interpretDeleteAccountResponse(200, { deleted: true })).toEqual({ ok: true, value: { deleted: true } });
    const bad = interpretDeleteAccountResponse(200, { deleted: "yes" });
    expect(!bad.ok && bad.error).toMatchObject({ status: 500, code: "INTERNAL" });
  });
  it("etkin hak uyarısı → 409 INDIVIDUAL_ACTIVE_SUBSCRIPTION (metin geçer)", () => {
    const text = "Öğrencinin App Store aboneliği etkin ve hesap silinince DURMAZ…";
    const out = interpretDeleteAccountResponse(409, { error: text, code: "active_subscription" });
    expect(!out.ok && out.error).toMatchObject({ status: 409, code: "INDIVIDUAL_ACTIVE_SUBSCRIPTION", message: text });
  });
  it("kurum kaydı / personel / bireysel değil → 409 INDIVIDUAL_NOT_DELETABLE", () => {
    for (const [status, code] of [
      [409, "institution_record"],
      [409, "staff_account"],
      [404, "not_individual"],
    ] as const) {
      const out = interpretDeleteAccountResponse(status, { error: "metin", code });
      expect(!out.ok && out.error, code).toMatchObject({ status: 409, code: "INDIVIDUAL_NOT_DELETABLE", message: "metin" });
    }
  });
  it("403 / 503 not_configured → CONFIG_MISSING; 500 metni geçer; bilinmeyen 409 kodu panel hatası", () => {
    const forbidden = interpretDeleteAccountResponse(403, { error: "Yetkisiz" });
    expect(!forbidden.ok && forbidden.error).toMatchObject({ status: 503, code: "CONFIG_MISSING" });
    const off = interpretDeleteAccountResponse(503, { error: "Bu sunucuda CRM bağlantısı kurulmadı.", code: "not_configured" });
    expect(!off.ok && off.error).toMatchObject({ status: 503, code: "CONFIG_MISSING" });
    const failed = interpretDeleteAccountResponse(500, { error: "Hesap denetlenemedi." });
    expect(!failed.ok && failed.error).toMatchObject({ status: 500, code: "INDIVIDUAL_PANEL_ERROR", message: "Hesap denetlenemedi." });
    const other = interpretDeleteAccountResponse(409, { error: "x", code: "something_else" });
    expect(!other.ok && other.error).toMatchObject({ status: 409, code: "INDIVIDUAL_PANEL_ERROR" });
  });
});
