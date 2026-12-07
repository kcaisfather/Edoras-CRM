import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/utils/csv";
import {
  WEB_PAYMENT_EXCEL_HEADER,
  buildWebPayments,
  canKeepAccess,
  countWebPaymentStates,
  defaultRefundKurus,
  filterWebPayments,
  formatIstanbulDateTime,
  formatPayerPhone,
  isWellFormedWebOrderId,
  isWebPaymentFilter,
  kurusToExcel,
  parseRefundAmount,
  parseRefundResult,
  refundInputSchema,
  refundOutcomeMessage,
  refundableKurus,
  resolveWebPaymentMonth,
  splitVatIncluded,
  studentNameByUser,
  webPaymentExcelRow,
  webPaymentExportFilename,
  webPaymentMonthBounds,
  webPaymentState,
  withoutTakeover,
  type PeriodChainRow,
  type WebPaymentRow,
} from "./web-payments";

const row = (over: Partial<WebPaymentRow> = {}): WebPaymentRow => ({
  provider_order_id: "EDRABC1234567890ABCDEF",
  user_id: "u1",
  product_id: "edoras_ai_koc_aylik",
  months: 1,
  amount_kurus: 35_000,
  paid_total_kurus: 35_000,
  vat_rate_percent: 20,
  status: "paid",
  settle_outcome: "started",
  payer_name: "Ayşe Demir",
  payer_email: "ayse@example.com",
  payer_phone: "05320000001",
  payer_city: "İstanbul",
  payer_district: "Kadıköy",
  period_start: "2026-11-19T11:05:00Z",
  period_end: "2026-12-19T11:05:00Z",
  subscription_id: "s1",
  paid_at: "2026-11-19T11:05:00Z",
  refunded_at: null,
  refunded_by: null,
  refunded_kurus: null,
  takeover_at: null,
  refund_suggested_kurus: null,
  ...over,
});

describe("splitVatIncluded (panel lib/individual-billing.ts kopyası)", () => {
  it("panel testleriyle aynı örnekler: 350 TL ve 900 TL, %20", () => {
    expect(splitVatIncluded(35_000, 20)).toEqual({ netKurus: 29_167, vatKurus: 5_833 });
    expect(splitVatIncluded(90_000, 20)).toEqual({ netKurus: 75_000, vatKurus: 15_000 });
  });
  it("toplam korunur; oran 0 ise KDV 0", () => {
    for (const total of [1, 99, 35_000, 90_000, 123_457]) {
      const { netKurus, vatKurus } = splitVatIncluded(total, 20);
      expect(netKurus + vatKurus).toBe(total);
    }
    expect(splitVatIncluded(35_000, 0)).toEqual({ netKurus: 35_000, vatKurus: 0 });
    expect(splitVatIncluded(10_000, 10)).toEqual({ netKurus: 9_091, vatKurus: 909 });
  });
});

describe("sipariş numarası (panel isWellFormedWebOrderId)", () => {
  it("8–64 harf/rakam", () => {
    expect(isWellFormedWebOrderId("EDRABC1234567890ABCDEF")).toBe(true);
    expect(isWellFormedWebOrderId("ABC1234")).toBe(false);
    expect(isWellFormedWebOrderId("EDR-1234567")).toBe(false);
    expect(isWellFormedWebOrderId("A".repeat(65))).toBe(false);
    expect(isWellFormedWebOrderId(undefined)).toBe(false);
  });
});

describe("ay süzgeci → İstanbul zaman aralığı", () => {
  it("boşsa bugünün İstanbul ayı; bozuksa null", () => {
    expect(resolveWebPaymentMonth(null, "2026-11-19")).toBe("2026-11");
    expect(resolveWebPaymentMonth("", "2026-11-19")).toBe("2026-11");
    expect(resolveWebPaymentMonth("2026-10", "2026-11-19")).toBe("2026-10");
    expect(resolveWebPaymentMonth("2026-13", "2026-11-19")).toBeNull();
    expect(resolveWebPaymentMonth("2026-1", "2026-11-19")).toBeNull();
    expect(resolveWebPaymentMonth("kasım", "2026-11-19")).toBeNull();
  });
  it("[ayın 1'i 00:00 +03:00, sonraki ayın 1'i) — yıl dönümü dahil", () => {
    expect(webPaymentMonthBounds("2026-11")).toEqual({ start: "2026-11-01T00:00:00+03:00", end: "2026-12-01T00:00:00+03:00" });
    expect(webPaymentMonthBounds("2026-12")).toEqual({ start: "2026-12-01T00:00:00+03:00", end: "2027-01-01T00:00:00+03:00" });
  });
  it("İstanbul gece yarısı sınırı: 31 Ekim 21:30 UTC = 1 Kasım 00:30 İstanbul → Kasım", () => {
    const { start, end } = webPaymentMonthBounds("2026-11");
    const inNov = Date.parse("2026-10-31T21:30:00Z");
    const inOct = Date.parse("2026-10-31T20:59:59Z");
    expect(inNov >= Date.parse(start) && inNov < Date.parse(end)).toBe(true);
    expect(inOct >= Date.parse(start)).toBe(false);
  });
});

describe("durum", () => {
  it("hak verildi / iade gerekir / iade edildi", () => {
    expect(webPaymentState("paid", "started")).toBe("granted");
    expect(webPaymentState("paid", "extended")).toBe("granted");
    expect(webPaymentState("paid", "replaced_gift")).toBe("granted");
    expect(webPaymentState("paid", "store_conflict")).toBe("needs_refund");
    expect(webPaymentState("paid", "account_gone")).toBe("needs_refund");
    expect(webPaymentState("paid", "amount_mismatch")).toBe("needs_refund");
    expect(webPaymentState("refunded", "started")).toBe("refunded");
    expect(webPaymentState("refunded", "amount_mismatch")).toBe("refunded");
  });
  it("ödenmiş ama sonucu boş / bilinmeyen satır bir insan baksın diye 'iade gerekir'", () => {
    expect(webPaymentState("paid", null)).toBe("needs_refund");
    expect(webPaymentState("paid", "yeni_bir_sonuc")).toBe("needs_refund");
  });
  it("MS6: dönemi mağaza aboneliğine devredilen hak verilmiş ödeme 'iade gerekir'; iade işaretlenince 'iade edildi'", () => {
    expect(webPaymentState("paid", "started", "2026-11-25T09:00:00Z")).toBe("needs_refund");
    expect(webPaymentState("paid", "extended", "2026-11-25T09:00:00Z")).toBe("needs_refund");
    expect(webPaymentState("refunded", "started", "2026-11-25T09:00:00Z")).toBe("refunded");
    expect(webPaymentState("paid", "started", null)).toBe("granted");
  });
  it("süzgeç değerleri", () => {
    expect(isWebPaymentFilter("all")).toBe(true);
    expect(isWebPaymentFilter("needs_refund")).toBe(true);
    expect(isWebPaymentFilter("paid")).toBe(false);
    expect(isWebPaymentFilter(null)).toBe(false);
  });
});

describe("buildWebPayments", () => {
  const names = studentNameByUser([
    { user_id: "u1", full_name: "  " },
    { user_id: "u1", full_name: "Ali Demir" },
    { user_id: "u1", full_name: "Başka Ad" },
    { user_id: "u2", full_name: "Zeynep Kaya" },
    { user_id: null, full_name: "Sahipsiz" },
  ]);

  it("öğrenci adı: ilk dolu ad; hesap silinmişse ad yok + işaret", () => {
    expect(names.get("u1")).toBe("Ali Demir");
    const [deleted, live] = buildWebPayments(
      [
        row({ provider_order_id: "ORDERLIVE1", paid_at: "2026-11-10T10:00:00Z" }),
        row({ provider_order_id: "ORDERGONE1", user_id: null, settle_outcome: "account_gone", subscription_id: null, paid_at: "2026-11-12T10:00:00Z" }),
      ],
      names,
      []
    );
    expect(deleted).toMatchObject({ orderId: "ORDERGONE1", accountDeleted: true, studentName: null, state: "needs_refund", hasPeriod: false });
    expect(live).toMatchObject({ orderId: "ORDERLIVE1", accountDeleted: false, studentName: "Ali Demir", state: "granted", hasPeriod: true });
  });

  it("en yeni ödeme üstte; bekleyen / düşen satırlar atılır", () => {
    const items = buildWebPayments(
      [
        row({ provider_order_id: "ORDEROLD01", paid_at: "2026-11-01T08:00:00Z" }),
        row({ provider_order_id: "ORDERPEND1", status: "pending", paid_at: null }),
        row({ provider_order_id: "ORDERNEW01", paid_at: "2026-11-20T08:00:00Z" }),
        row({ provider_order_id: "ORDERFAIL1", status: "failed", paid_at: null }),
        row({ provider_order_id: "ORDERMID01", status: "refunded", paid_at: "2026-11-05T08:00:00Z" }),
      ],
      names,
      []
    );
    expect(items.map((i) => i.orderId)).toEqual(["ORDERNEW01", "ORDERMID01", "ORDEROLD01"]);
  });

  it("aynı döneme bağlı DİĞER ödenmiş ödemeler (iade edilenler ve başka dönemler sayılmaz)", () => {
    const chain: PeriodChainRow[] = [
      { provider_order_id: "ORDERA0001", subscription_id: "s1", status: "paid" },
      { provider_order_id: "ORDERA0002", subscription_id: "s1", status: "paid" },
      { provider_order_id: "ORDERA0003", subscription_id: "s1", status: "paid" },
      { provider_order_id: "ORDERA0004", subscription_id: "s1", status: "refunded" },
      { provider_order_id: "ORDERB0001", subscription_id: "s2", status: "paid" },
    ];
    const [a, b, c] = buildWebPayments(
      [
        row({ provider_order_id: "ORDERA0001", subscription_id: "s1", paid_at: "2026-11-03T08:00:00Z" }),
        row({ provider_order_id: "ORDERB0001", subscription_id: "s2", user_id: "u2", paid_at: "2026-11-02T08:00:00Z" }),
        row({ provider_order_id: "ORDERNOSUB", subscription_id: null, settle_outcome: "store_conflict", paid_at: "2026-11-01T08:00:00Z" }),
      ],
      names,
      chain
    );
    expect(a.otherPaidOnPeriod).toBe(2);
    expect(b.otherPaidOnPeriod).toBe(0);
    expect(c.otherPaidOnPeriod).toBe(0);
  });

  it("MS6 devri: önerilen iade yalnız devirde taşınır; 421 yokken (withoutTakeover) devir alanları boş", () => {
    const [taken, plain] = buildWebPayments(
      [
        row({ provider_order_id: "ORDERTAKE1", takeover_at: "2026-11-25T09:00:00Z", refund_suggested_kurus: 28_000, paid_at: "2026-11-20T08:00:00Z" }),
        row({ provider_order_id: "ORDERPLAIN", refund_suggested_kurus: 9_999, paid_at: "2026-11-19T08:00:00Z" }),
      ],
      names,
      []
    );
    expect(taken).toMatchObject({ state: "needs_refund", takeoverAt: "2026-11-25T09:00:00Z", refundSuggestedKurus: 28_000 });
    // Devir yoksa sütunda değer olsa bile gösterilmez (yalnız 421 fonksiyonu ikisini birlikte yazar).
    expect(plain).toMatchObject({ state: "granted", takeoverAt: null, refundSuggestedKurus: null });

    const { takeover_at: _t, refund_suggested_kurus: _r, refunded_kurus: _k, ...old } = row();
    expect(withoutTakeover(old)).toEqual(row());
  });

  it("durum sayıları ve süzgeç", () => {
    const items = buildWebPayments(
      [
        row({ provider_order_id: "ORDERGRNT1" }),
        row({ provider_order_id: "ORDERGRNT2", settle_outcome: "extended" }),
        row({ provider_order_id: "ORDERNEED1", settle_outcome: "amount_mismatch" }),
        row({ provider_order_id: "ORDERREFD1", status: "refunded" }),
      ],
      names,
      []
    );
    expect(countWebPaymentStates(items)).toEqual({ all: 4, granted: 2, needs_refund: 1, refunded: 1 });
    expect(filterWebPayments(items, "needs_refund").map((i) => i.orderId)).toEqual(["ORDERNEED1"]);
    expect(filterWebPayments(items, "all")).toHaveLength(4);
  });
});

describe("muhasebe dosyası (Excel)", () => {
  const [payment] = buildWebPayments([row()], new Map([["u1", "Ali Demir"]]), []);

  it("tutar biçimi kuruştan, ondalık virgül; telefon boşluklu (baştaki 0 kalsın)", () => {
    expect(kurusToExcel(35_000)).toBe("350,00");
    expect(kurusToExcel(29_167)).toBe("291,67");
    expect(kurusToExcel(5)).toBe("0,05");
    expect(kurusToExcel(null)).toBe("");
    expect(formatPayerPhone("05320000001")).toBe("0532 000 00 01");
    expect(formatPayerPhone("+905320000001")).toBe("+905320000001");
  });

  it("İstanbul saatiyle tarih", () => {
    expect(formatIstanbulDateTime("2026-11-19T11:05:00Z")).toBe("19.11.2026 14:05");
    expect(formatIstanbulDateTime("2026-10-31T21:30:00Z")).toBe("01.11.2026 00:30");
    expect(formatIstanbulDateTime(null)).toBe("");
  });

  it("bir ödeme → bir satır, başlıkla aynı sütun sayısı", () => {
    const cells = webPaymentExcelRow(payment);
    expect(cells).toHaveLength(WEB_PAYMENT_EXCEL_HEADER.length);
    expect(cells).toEqual([
      "19.11.2026 14:05",
      "EDRABC1234567890ABCDEF",
      "Ayşe Demir",
      "ayse@example.com",
      "0532 000 00 01",
      "İstanbul",
      "Kadıköy",
      "AI Koç · 1 ay",
      "350,00",
      20,
      "291,67",
      "58,33",
      "350,00",
      "Hak verildi",
      "",
      "",
      "",
    ]);
  });

  it("iade edilmiş + eksik çekilmiş ödeme: durum ve iade tarihi; çekilen tutar ayrı sütunda", () => {
    const [refunded] = buildWebPayments(
      [
        row({
          months: 3,
          amount_kurus: 90_000,
          paid_total_kurus: 45_000,
          settle_outcome: "amount_mismatch",
          status: "refunded",
          refunded_at: "2026-11-20T07:00:00Z",
        }),
      ],
      new Map(),
      []
    );
    const cells = webPaymentExcelRow(refunded);
    expect(cells.slice(7)).toEqual(["AI Koç · 3 ay", "900,00", 20, "750,00", "150,00", "450,00", "İade edildi", "20.11.2026 10:00", "", ""]);
  });

  it("MS6 devri: durum 'İade gerekir', önerilen iade son sütunda", () => {
    const [taken] = buildWebPayments(
      [row({ takeover_at: "2026-11-25T09:00:00Z", refund_suggested_kurus: 28_000 })],
      new Map(),
      []
    );
    const cells = webPaymentExcelRow(taken);
    expect(cells).toHaveLength(WEB_PAYMENT_EXCEL_HEADER.length);
    expect(cells.slice(-4)).toEqual(["İade gerekir", "", "280,00", ""]);
  });

  it("ödeyen adı formül gibi başlasa da dosyada metin kalır (csv kaçışı)", () => {
    const [evil] = buildWebPayments([row({ payer_name: "=HYPERLINK(1)" })], new Map(), []);
    const csv = toCsv([...WEB_PAYMENT_EXCEL_HEADER], [webPaymentExcelRow(evil)]);
    expect(csv).toContain("'=HYPERLINK(1)");
  });

  it("dosya adı süzgeci taşır", () => {
    expect(webPaymentExportFilename("2026-11", "all")).toBe("ai-koc-web-odemeleri-2026-11");
    expect(webPaymentExportFilename("2026-11", "needs_refund")).toBe("ai-koc-web-odemeleri-2026-11-iade-gerekir");
  });
});

describe("iade işareti sonucu", () => {
  it("fonksiyon dönüşü ayrıştırılır; tanınmayan biçim null", () => {
    expect(parseRefundResult({ ok: true, outcome: "refunded", access_closed: true, user_id: "u1" })).toEqual({
      outcome: "refunded",
      accessClosed: true,
    });
    expect(parseRefundResult({ ok: true, outcome: "already_refunded" })).toEqual({ outcome: "already_refunded", accessClosed: false });
    expect(parseRefundResult({ ok: false, outcome: "not_paid" })).toEqual({ outcome: "not_paid", accessClosed: false });
    expect(parseRefundResult({ ok: false, outcome: "unknown_order" })).toEqual({ outcome: "unknown_order", accessClosed: false });
    expect(parseRefundResult({ ok: true, outcome: "already_settled" })).toBeNull();
    expect(parseRefundResult(null)).toBeNull();
    expect(parseRefundResult("refunded")).toBeNull();
  });

  it("sonuç → Türkçe metin ve bildirim türü", () => {
    expect(refundOutcomeMessage({ outcome: "refunded", accessClosed: true })).toEqual({
      tone: "success",
      text: "İade edildi olarak işaretlendi. Öğrencinin AI Koç erişimi kapatıldı.",
    });
    expect(refundOutcomeMessage({ outcome: "refunded", accessClosed: false })).toEqual({
      tone: "success",
      text: "İade edildi olarak işaretlendi. Açık bir AI Koç dönemi yoktu; erişim değişmedi.",
    });
    expect(refundOutcomeMessage({ outcome: "already_refunded", accessClosed: false }).tone).toBe("info");
    expect(refundOutcomeMessage({ outcome: "not_paid", accessClosed: false }).tone).toBe("error");
    expect(refundOutcomeMessage({ outcome: "unknown_order", accessClosed: false }).text).toBe("Bu sipariş numarasıyla bir ödeme bulunamadı.");
  });
});

describe("kısmi iade (KI1, panel 485)", () => {
  const build = (over: Partial<WebPaymentRow> = {}) => buildWebPayments([row(over)], new Map(), [])[0];

  it("tutar: virgüllü ve binlik noktalı yazım kuruşa; sıfır, eksi ve bozuk değer reddedilir", () => {
    expect(parseRefundAmount("350")).toBe(35_000);
    expect(parseRefundAmount(" 350,5 ")).toBe(35_050);
    expect(parseRefundAmount("1.250,07")).toBe(125_007);
    for (const bad of ["", "0", "0,00", "-5", "12,345", "12.5", "abc", "1,2,3"]) expect(parseRefundAmount(bad)).toBeNull();
  });

  it("kalan: fiilen çekilen tutar eksi kaydedilen; çekilen bilinmiyorsa satış fiyatı", () => {
    expect(refundableKurus(build({ paid_total_kurus: 36_500 }))).toBe(36_500);
    expect(refundableKurus(build({ paid_total_kurus: null }))).toBe(35_000);
    expect(refundableKurus(build({ refunded_kurus: 10_000 }))).toBe(25_000);
  });

  it("hazır tutar: devirde önerilen (kalanı aşmaz), yoksa kalanın tamamı", () => {
    expect(defaultRefundKurus(build())).toBe(35_000);
    const taken = { takeover_at: "2026-11-25T09:00:00Z", refund_suggested_kurus: 28_000 };
    expect(defaultRefundKurus(build(taken))).toBe(28_000);
    expect(defaultRefundKurus(build({ ...taken, refunded_kurus: 20_000 }))).toBe(15_000);
  });

  it("erişim seçimi yalnız süren hakta ve kalandan az tutarda sorulur", () => {
    expect(canKeepAccess(build(), 10_000)).toBe(true);
    expect(canKeepAccess(build(), 35_000)).toBe(false);
    expect(canKeepAccess(build(), null)).toBe(false);
    expect(canKeepAccess(build({ subscription_id: null }), 10_000)).toBe(false);
    expect(canKeepAccess(build({ settle_outcome: "amount_mismatch" }), 10_000)).toBe(false);
    expect(canKeepAccess(build({ takeover_at: "2026-11-25T09:00:00Z" }), 10_000)).toBe(false);
  });

  it("açık kalan kısmi iade: durum 'Hak verildi' kalır, tutar listede ve dosyada görünür", () => {
    const partial = build({ refunded_kurus: 10_000, refunded_at: "2026-11-20T07:00:00Z" });
    expect(partial).toMatchObject({ status: "paid", state: "granted", refundedKurus: 10_000 });
    expect(webPaymentExcelRow(partial).slice(-4)).toEqual(["Hak verildi", "20.11.2026 10:00", "", "100,00"]);
  });

  it("istek gövdesi ve yeni sonuçlar", () => {
    expect(refundInputSchema.safeParse({ amountKurus: 100, closeAccess: false, previousKurus: 0 }).success).toBe(true);
    expect(refundInputSchema.safeParse({ amountKurus: 0, closeAccess: false, previousKurus: 0 }).success).toBe(false);
    expect(refundInputSchema.safeParse({ amountKurus: 100.5, closeAccess: true, previousKurus: 0 }).success).toBe(false);
    expect(refundInputSchema.safeParse({ amountKurus: 100 }).success).toBe(false);
    expect(parseRefundResult({ outcome: "partially_refunded", access_closed: false })).toEqual({ outcome: "partially_refunded", accessClosed: false });
    expect(refundOutcomeMessage({ outcome: "partially_refunded", accessClosed: false }).tone).toBe("success");
    expect(refundOutcomeMessage({ outcome: "changed", accessClosed: false }).tone).toBe("error");
    expect(refundOutcomeMessage({ outcome: "invalid_amount", accessClosed: false }).tone).toBe("error");
  });
});
