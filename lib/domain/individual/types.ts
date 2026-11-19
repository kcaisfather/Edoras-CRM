/** Bireysel (B2C) uçlarının yanıt şekilleri — istemci ve sunucu ortak (saf tip). */
import type { CampaignCodeStatus, CampaignOwnerType, ReferralSource } from "./campaign-codes";
import type { ChannelReferralItem, DayRange, HeardFromItem } from "./channel-report";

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
