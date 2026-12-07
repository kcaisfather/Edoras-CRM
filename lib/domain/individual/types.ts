/** Bireysel (B2C) uçlarının yanıt şekilleri — istemci ve sunucu ortak (saf tip). */
import type { CampaignCodeStatus, CampaignOwnerType, ReferralSource } from "./campaign-codes";
import type { ChannelReferralItem, DayRange, HeardFromItem } from "./channel-report";
import type { ListedPaymentStatus, SettleOutcome, WebPaymentFilter, WebPaymentState } from "./web-payments";
import type {
  StoreBinding,
  StoreGroup,
  StoreGroupFilter,
  StorePlatform,
  StoreStatus,
  StoreSubscriptionQuery,
} from "./store-subscriptions";

/** GET /api/individual/campaign-codes satırı (en yeni üstte). */
export interface CampaignCode {
  id: string;
  code: string;
  name: string;
  ownerName: string;
  ownerType: CampaignOwnerType;
  /** Panelin baktığı an (`expires_at`); süresizse null. */
  expiresAt: string | null;
  /** Gösterim: son geçerli İstanbul günü (dahil); süresizse null. */
  lastValidDay: string | null;
  disabledAt: string | null;
  createdAt: string;
  status: CampaignCodeStatus;
  /** Bu kodla gelen kayıt (getiren = bu kod; tüm zamanlar). */
  signups: number;
}

/** GET /api/individual/channel-report. */
export interface ChannelReport {
  range: DayRange;
  referrals: ChannelReferralItem[];
  sourceTotals: Record<ReferralSource, number>;
  referralTotal: number;
  heardFrom: HeardFromItem[];
  heardFromTotal: number;
}

/** GET /api/individual/web-payments satırı — AI Koç web ödemesi (Edoras 420 `individual_web_payments`; ödenmiş / iade). */
export interface WebPayment {
  /** PayTR sipariş numarası (`provider_order_id`). */
  orderId: string;
  paidAt: string;
  /** Ödeyen (veli ya da öğrencinin kendisi; OD13). Yalnız ADMIN görür. */
  payer: { name: string; email: string; phone: string; city: string; district: string };
  /** Hesap silinmiş (`user_id` boş): kayıt yasal saklama için kalır, öğrenci bağı kopar. */
  accountDeleted: boolean;
  /** Edoras `students.full_name`; hesap silinmişse ya da öğrenci satırı yoksa null. */
  studentName: string | null;
  productId: string;
  months: number;
  /** KDV DAHİL satış fiyatı, kuruş. */
  amountKurus: number;
  /** Sağlayıcının bildirdiği, müşteriden fiilen çekilen tutar (kuruş). */
  paidTotalKurus: number | null;
  vatRatePercent: number;
  status: ListedPaymentStatus;
  settleOutcome: SettleOutcome | null;
  state: WebPaymentState;
  periodStart: string | null;
  periodEnd: string | null;
  /** Ödeme bir AI Koç dönemine bağlı mı (hak verildiyse evet). */
  hasPeriod: boolean;
  /** Aynı döneme bağlı, iade edilmemiş DİĞER ödeme sayısı: iade işareti dönemi kapatınca onlar da etkilenir. */
  otherPaidOnPeriod: number;
  refundedAt: string | null;
  refundedBy: string | null;
  /** KI1 (panel 485): PayTR'den iade edildiği kaydedilen toplam, kuruş; `status` "paid" ise kısmi iade. */
  refundedKurus: number | null;
  /** MS6 (panel 421): mağaza aboneliği bu ödemenin dönemini devraldığı an; yoksa null. */
  takeoverAt: string | null;
  /** MS6: kullanılmayan gün oranında önerilen iade, kuruş (yalnız devirde dolu). */
  refundSuggestedKurus: number | null;
}

/** GET /api/individual/web-payments?month=YYYY-MM — ayın bütün ödenmiş / iade satırları (durum süzgeci istemcide). */
export interface WebPaymentList {
  month: string;
  items: WebPayment[];
  counts: Record<WebPaymentFilter, number>;
}

/** GET /api/individual/store-subscriptions satırı — AI Koç mağaza aboneliği (Edoras 403 + 421; salt okunur). */
export interface StoreSubscription {
  id: string;
  platform: StorePlatform;
  productId: string;
  productLabel: string;
  status: StoreStatus;
  group: StoreGroup;
  binding: StoreBinding;
  /** Bağlı hesabın (ya da çift abonelikte sahibin) öğrenci adı; bulunamazsa null. */
  studentName: string | null;
  periodEnd: string | null;
  /** Otomatik yenileme açık mı; false = iptal edildi (dönem sonunda biter); bilinmiyorsa null. */
  autoRenew: boolean | null;
  sandbox: boolean;
  createdAt: string;
  updatedAt: string;
  /** Durumun mağazadan en son okunduğu an. */
  syncedAt: string | null;
}

/** GET /api/individual/store-subscriptions?group&platform&sandbox&page — bir sayfa + grup sayıları. */
export interface StoreSubscriptionList {
  query: StoreSubscriptionQuery;
  items: StoreSubscription[];
  /** Grup sayıları (platform + deneme süzgeciyle); `all` = dördünün toplamı. */
  counts: Record<StoreGroupFilter, number>;
  pageSize: number;
}
