/**
 * ÖSYM kodlu AIG sorularının panel KONUSU (TYT/AYT katalog `topics.id`), kazanımı eşleşmeyen kodlar için (04.12).
 *
 * Neden: `OSYM_OBJECTIVE_MAP` yalnız tek gerçek MEB kazanımına güvenle bağlanan 38 kodu taşır; kalan kodların
 * soruları Haiku onaylasa da panele GİTMİYORDU (04.12: 265 soru kuyrukta). Bu kodların ünite adı katalogdaki konu
 * adıyla birebir aynı ("Sinir Sistemi kapsamında “İmpuls iletimi”" → AYT Biyoloji / Sinir Sistemi); konuya bağlamak
 * güvenli, kazanıma bağlamak tahmin olurdu (kazanım uydurulmaz). Soru panele `objective_id` BOŞ, `topic_id` dolu
 * yazılır: düelloda ve AI Koç'un konu sinyalinde kullanılır, kazanım bazlı Mini Test'te çıkmaz.
 *
 * Üretim: panelden TYT/AYT konu listesi (04.12) + üreticinin `objectives.json` ünite adları, ad eşleşmesi; 109 kodun
 * 105'i ad birebir, 4'ü elle doğrulandı (Doppler → Dalga Mekaniği, Dünya Edebiyatı → Dünya Edebiyatı ve Edebî Akımlar).
 * YDT İngilizce kodlarının katalogda konusu yok (listede yok). Elle dondurulmuş liste: katalog değişirse yeniden üretilir.
 */
export const AIG_TOPIC_MAP: ReadonlyMap<string, number> = new Map([
  ["AYT.BIY.01.02", 153], // AYT Biyoloji / Sinir Sistemi
  ["AYT.BIY.01.06", 153], // AYT Biyoloji / Sinir Sistemi
  ["AYT.BIY.02.03", 154], // AYT Biyoloji / Endokrin Sistem
  ["AYT.BIY.02.04", 154], // AYT Biyoloji / Endokrin Sistem
  ["AYT.BIY.04.01", 156], // AYT Biyoloji / Sindirim Sistemi
  ["AYT.BIY.05.01", 157], // AYT Biyoloji / Dolaşım Sistemi
  ["AYT.BIY.05.04", 157], // AYT Biyoloji / Dolaşım Sistemi
  ["AYT.BIY.09.06", 161], // AYT Biyoloji / Komünite ve Popülasyon Ekolojisi
  ["AYT.BIY.10.01", 162], // AYT Biyoloji / Genetik
  ["AYT.BIY.10.02", 162], // AYT Biyoloji / Genetik
  ["AYT.BIY.10.08", 162], // AYT Biyoloji / Genetik
  ["AYT.FIZ.02.05", 133], // AYT Fizik / Kuvvet ve Hareket
  ["AYT.FIZ.02.08", 133], // AYT Fizik / Kuvvet ve Hareket
  ["AYT.FIZ.03.06", 134], // AYT Fizik / İş - Güç - Enerji
  ["AYT.FIZ.04.05", 135], // AYT Fizik / İtme ve Momentum
  ["AYT.FIZ.05.01", 136], // AYT Fizik / Tork ve Denge
  ["AYT.FIZ.06.03", 137], // AYT Fizik / Elektrik ve Manyetizma
  ["AYT.FIZ.07.06", 138], // AYT Fizik / Dalga Mekaniği
  ["AYT.FIZ.09.01", 140], // AYT Fizik / Modern Fizik
  ["AYT.FIZ.10.05", 141], // AYT Fizik / Modern Fiziğin Teknolojideki Uygulamaları
  ["AYT.KIM.01.02", 142], // AYT Kimya / Modern Atom Teorisi
  ["AYT.KIM.09.04", 150], // AYT Kimya / Elektrokimya
  ["AYT.KIM.09.06", 150], // AYT Kimya / Elektrokimya
  ["AYT.KIM.10.02", 151], // AYT Kimya / Organik Kimya
  ["AYT.KIM.10.09", 151], // AYT Kimya / Organik Kimya
  ["AYT.MAT.06.09", 103], // AYT Matematik / Trigonometri
  ["AYT.MAT.09.07", 106], // AYT Matematik / Limit
  ["AYT.MAT.10.07", 107], // AYT Matematik / Türev
  ["AYT.MAT.11.03", 108], // AYT Matematik / İntegral
  ["AYT.MAT.13.05", 110], // AYT Matematik / Çemberin Analitiği
  ["AYT.TUR.05.05", 121], // AYT Türk Dili ve Edebiyatı / İslamiyet Öncesi Türk Edebiyatı
  ["AYT.TUR.08.01", 124], // AYT Türk Dili ve Edebiyatı / Divan Edebiyatı
  ["AYT.TUR.08.04", 124], // AYT Türk Dili ve Edebiyatı / Divan Edebiyatı
  ["AYT.TUR.09.01", 125], // AYT Türk Dili ve Edebiyatı / Tanzimat Edebiyatı
  ["AYT.TUR.09.03", 125], // AYT Türk Dili ve Edebiyatı / Tanzimat Edebiyatı
  ["AYT.TUR.09.07", 125], // AYT Türk Dili ve Edebiyatı / Tanzimat Edebiyatı
  ["AYT.TUR.10.01", 126], // AYT Türk Dili ve Edebiyatı / Servetifünun Edebiyatı
  ["AYT.TUR.10.02", 126], // AYT Türk Dili ve Edebiyatı / Servetifünun Edebiyatı
  ["AYT.TUR.10.04", 126], // AYT Türk Dili ve Edebiyatı / Servetifünun Edebiyatı
  ["AYT.TUR.12.03", 128], // AYT Türk Dili ve Edebiyatı / Millî Edebiyat
  ["AYT.TUR.14.02", 130], // AYT Türk Dili ve Edebiyatı / Cumhuriyet Dönemi Roman ve Hikâye
  ["AYT.TUR.15.01", 131], // AYT Türk Dili ve Edebiyatı / Dünya Edebiyatı ve Edebî Akımlar
  ["AYT.TUR.15.04", 131], // AYT Türk Dili ve Edebiyatı / Dünya Edebiyatı ve Edebî Akımlar
  ["AYT.TUR.15.07", 131], // AYT Türk Dili ve Edebiyatı / Dünya Edebiyatı ve Edebî Akımlar
  ["TYT.BIY.03.03", 63], // TYT Biyoloji / Hücre
  ["TYT.BIY.03.09", 63], // TYT Biyoloji / Hücre
  ["TYT.BIY.04.02", 64], // TYT Biyoloji / Hücre Bölünmeleri
  ["TYT.BIY.04.03", 64], // TYT Biyoloji / Hücre Bölünmeleri
  ["TYT.BIY.04.04", 64], // TYT Biyoloji / Hücre Bölünmeleri
  ["TYT.BIY.06.06", 66], // TYT Biyoloji / Ekoloji
  ["TYT.BIY.06.09", 66], // TYT Biyoloji / Ekoloji
  ["TYT.BIY.06.10", 66], // TYT Biyoloji / Ekoloji
  ["TYT.BIY.07.01", 67], // TYT Biyoloji / Canlıların Sınıflandırılması
  ["TYT.BIY.07.02", 67], // TYT Biyoloji / Canlıların Sınıflandırılması
  ["TYT.BIY.07.08", 67], // TYT Biyoloji / Canlıların Sınıflandırılması
  ["TYT.COG.01.02", 77], // TYT Coğrafya / Doğa ve İnsan
  ["TYT.COG.01.03", 77], // TYT Coğrafya / Doğa ve İnsan
  ["TYT.COG.04.01", 80], // TYT Coğrafya / İklim Bilgisi
  ["TYT.COG.04.02", 80], // TYT Coğrafya / İklim Bilgisi
  ["TYT.COG.06.02", 82], // TYT Coğrafya / Nüfus ve Yerleşme
  ["TYT.COG.08.01", 84], // TYT Coğrafya / Bölgeler ve Çevre
  ["TYT.COG.08.04", 84], // TYT Coğrafya / Bölgeler ve Çevre
  ["TYT.FEL.01.02", 85], // TYT Felsefe / Felsefeye Giriş
  ["TYT.FIZ.01.03", 42], // TYT Fizik / Fizik Bilimine Giriş
  ["TYT.FIZ.02.03", 43], // TYT Fizik / Madde ve Özellikleri
  ["TYT.FIZ.03.05", 44], // TYT Fizik / Hareket ve Kuvvet
  ["TYT.FIZ.04.01", 45], // TYT Fizik / İş - Güç - Enerji
  ["TYT.FIZ.04.02", 45], // TYT Fizik / İş - Güç - Enerji
  ["TYT.FIZ.08.02", 49], // TYT Fizik / Dalgalar
  ["TYT.FIZ.09.05", 50], // TYT Fizik / Optik
  ["TYT.KIM.01.02", 51], // TYT Kimya / Kimya Bilimi
  ["TYT.KIM.03.02", 53], // TYT Kimya / Kimyasal Türler Arası Etkileşimler
  ["TYT.KIM.09.04", 59], // TYT Kimya / Karışımlar
  ["TYT.KIM.10.04", 60], // TYT Kimya / Asitler - Bazlar - Tuzlar
  ["TYT.MAT.06.03", 21], // TYT Matematik / Basit Eşitsizlikler
  ["TYT.MAT.10.06", 25], // TYT Matematik / Çarpanlara Ayırma
  ["TYT.MAT.11.03", 26], // TYT Matematik / Denklem Çözme
  ["TYT.MAT.14.06", 29], // TYT Matematik / Kümeler
  ["TYT.MAT.15.04", 30], // TYT Matematik / Fonksiyonlar
  ["TYT.MAT.16.03", 31], // TYT Matematik / Permütasyon
  ["TYT.MAT.17.04", 32], // TYT Matematik / Kombinasyon
  ["TYT.TAR.04.05", 71], // TYT Tarih / İlk ve Orta Çağlarda Türk Dünyası
  ["TYT.TAR.05.05", 72], // TYT Tarih / İslam Medeniyetinin Doğuşu
  ["TYT.TAR.06.01", 73], // TYT Tarih / Türklerin İslamiyet’i Kabulü
  ["TYT.TAR.06.03", 73], // TYT Tarih / Türklerin İslamiyet’i Kabulü
  ["TYT.TAR.06.04", 73], // TYT Tarih / Türklerin İslamiyet’i Kabulü
  ["TYT.TAR.07.02", 74], // TYT Tarih / Osanlı Tarihi
  ["TYT.TAR.08.01", 75], // TYT Tarih / Milli Mücadele
  ["TYT.TAR.08.06", 75], // TYT Tarih / Milli Mücadele
  ["TYT.TAR.09.03", 76], // TYT Tarih / Atatürkçülük ve Cumhuriyet
  ["TYT.TUR.04.02", 8], // TYT Türkçe / Ses Bilgisi
  ["TYT.TUR.04.03", 8], // TYT Türkçe / Ses Bilgisi
  ["TYT.TUR.04.05", 8], // TYT Türkçe / Ses Bilgisi
  ["TYT.TUR.04.08", 8], // TYT Türkçe / Ses Bilgisi
  ["TYT.TUR.05.01", 9], // TYT Türkçe / Yazım Kuralları
  ["TYT.TUR.05.02", 9], // TYT Türkçe / Yazım Kuralları
  ["TYT.TUR.05.04", 9], // TYT Türkçe / Yazım Kuralları
  ["TYT.TUR.06.02", 10], // TYT Türkçe / Noktalama İşaretleri
  ["TYT.TUR.06.05", 10], // TYT Türkçe / Noktalama İşaretleri
  ["TYT.TUR.06.09", 10], // TYT Türkçe / Noktalama İşaretleri
  ["TYT.TUR.07.01", 11], // TYT Türkçe / Sözcük Türleri
  ["TYT.TUR.07.02", 11], // TYT Türkçe / Sözcük Türleri
  ["TYT.TUR.07.03", 11], // TYT Türkçe / Sözcük Türleri
  ["TYT.TUR.07.04", 11], // TYT Türkçe / Sözcük Türleri
  ["TYT.TUR.07.08", 11], // TYT Türkçe / Sözcük Türleri
  ["TYT.TUR.08.05", 12], // TYT Türkçe / Fiiller
  ["TYT.TUR.08.06", 12], // TYT Türkçe / Fiiller
  ["TYT.TUR.08.07", 12], // TYT Türkçe / Fiiller
  ["TYT.TUR.10.01", 14], // TYT Türkçe / Cümle Türleri
]);
