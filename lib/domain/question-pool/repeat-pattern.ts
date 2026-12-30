/**
 * Tekrar eden kalıp sorusu (30.12). Gece işi aynı kalıbı aynı kazanım için yeniden üretiyor (yalnız sayılar ya da adlar
 * değişiyor); ön inceleme her soruya tek tek baktığı için bunu göremez ve hepsini onaylardı. 30.12'de panelde böyle 401
 * soru elle kapatıldı. Kural: aynı kalıp + aynı kazanım kodundan etkin soru varken yenisi kendiliğinden onaylanmaz.
 */

/** Panelde bir kazanımın / konunun testi en az bu kadar soruyla açılır (Edoras `lib/mini-test/index.ts`). */
export const MINI_TEST_MIN_QUESTIONS = 3;

export const REPEAT_PATTERN_ISSUE = "aynı kalıp ve kazanımdan havuzda soru var";

export type ActiveTwinState = {
  /** Panelde etkin, aynı kalıp ve aynı kazanım kodundan soru sayısı. */
  twinCount: number;
  /** İkizin bağlı olduğu kazanım ve konunun etkin soru sayıları (bağ yoksa listede yok). */
  targetCounts: number[];
};

/** İstisna: kazanımın ya da konunun testi henüz açılmıyorsa tekrar soru da işe yarar (test hiç olmamasından iyidir). */
export function isRepeatPattern({ twinCount, targetCounts }: ActiveTwinState): boolean {
  return twinCount > 0 && targetCounts.every((count) => count >= MINI_TEST_MIN_QUESTIONS);
}
