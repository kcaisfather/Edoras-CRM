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

/**
 * ÜNİTE (kodun ilk üç parçası) → panel konusu (24.12). Yukarıdaki kod listesi 04.12'de donduruldu; o günden sonra eklenen
 * kalıpların kodları listede olmadığı için soruları Haiku onaylasa da panele gidemedi (24.12: 99 kod). Kodun ünitesi konuyu zaten
 * belirliyor (üreticinin `aig/units.ts` `CATALOG_UNITS` tablosu: ünite adı = katalog konu adı), bu yüzden eşleme üniteyle
 * yapılır: aynı üniteye yeni kod eklenince burada değişiklik gerekmez. Üretim: `CATALOG_UNITS` × panel TYT/AYT konuları
 * (24.12), ad birebir; tek elle satır TYT.TAR.07 (katalogdaki ad "Osanlı Tarihi" diye yazılmış). Yukarıdaki 109 kodun
 * hepsi bu tablodan aynı konuyu verir (testte denetlenir). YDT İngilizce ünitelerinin katalogda konusu yok.
 */
export const AIG_UNIT_TOPIC_MAP: ReadonlyMap<string, number> = new Map([
  ["TYT.BIY.01", 61], // TYT Biyoloji / Canlıların Ortak Özellikleri
  ["TYT.BIY.02", 62], // TYT Biyoloji / Canlıların Temel Bileşenleri
  ["TYT.BIY.03", 63], // TYT Biyoloji / Hücre
  ["TYT.BIY.04", 64], // TYT Biyoloji / Hücre Bölünmeleri
  ["TYT.BIY.05", 65], // TYT Biyoloji / Kalıtım
  ["TYT.BIY.06", 66], // TYT Biyoloji / Ekoloji
  ["TYT.BIY.07", 67], // TYT Biyoloji / Canlıların Sınıflandırılması
  ["TYT.COG.01", 77], // TYT Coğrafya / Doğa ve İnsan
  ["TYT.COG.02", 78], // TYT Coğrafya / Harita Bilgisi
  ["TYT.COG.03", 79], // TYT Coğrafya / Dünya'nın Şekli ve Hareketleri
  ["TYT.COG.04", 80], // TYT Coğrafya / İklim Bilgisi
  ["TYT.COG.05", 81], // TYT Coğrafya / Yer Şekilleri
  ["TYT.COG.06", 82], // TYT Coğrafya / Nüfus ve Yerleşme
  ["TYT.COG.07", 83], // TYT Coğrafya / Ekonomik Faaliyetler
  ["TYT.COG.08", 84], // TYT Coğrafya / Bölgeler ve Çevre
  ["TYT.DIN.01", 92], // TYT Din Kültürü / Bilgi ve İnanç
  ["TYT.DIN.02", 93], // TYT Din Kültürü / İslam ve İbadet
  ["TYT.DIN.03", 94], // TYT Din Kültürü / Ahlak ve Değerler
  ["TYT.DIN.04", 95], // TYT Din Kültürü / Hz. Muhammed
  ["TYT.DIN.05", 96], // TYT Din Kültürü / Kur’an ve Yorumu
  ["TYT.DIN.06", 97], // TYT Din Kültürü / Din ve Hayat
  ["TYT.FEL.01", 85], // TYT Felsefe / Felsefeye Giriş
  ["TYT.FEL.02", 86], // TYT Felsefe / Bilgi Felsefesi
  ["TYT.FEL.03", 87], // TYT Felsefe / Varlık Felsefesi
  ["TYT.FEL.04", 88], // TYT Felsefe / Ahlak Felsefesi
  ["TYT.FEL.05", 89], // TYT Felsefe / Din Felsefesi
  ["TYT.FEL.06", 90], // TYT Felsefe / Siyaset Felsefesi
  ["TYT.FEL.07", 91], // TYT Felsefe / Sanat Felsefesi
  ["TYT.FIZ.01", 42], // TYT Fizik / Fizik Bilimine Giriş
  ["TYT.FIZ.02", 43], // TYT Fizik / Madde ve Özellikleri
  ["TYT.FIZ.03", 44], // TYT Fizik / Hareket ve Kuvvet
  ["TYT.FIZ.04", 45], // TYT Fizik / İş - Güç - Enerji
  ["TYT.FIZ.05", 46], // TYT Fizik / Isı - Sıcaklık - Genleşme
  ["TYT.FIZ.06", 47], // TYT Fizik / Basınç
  ["TYT.FIZ.07", 48], // TYT Fizik / Elektrik ve Manyetizma
  ["TYT.FIZ.08", 49], // TYT Fizik / Dalgalar
  ["TYT.FIZ.09", 50], // TYT Fizik / Optik
  ["TYT.GEO.01", 35], // TYT Geometri / Doğruda Açılar
  ["TYT.GEO.02", 36], // TYT Geometri / Üçgenler
  ["TYT.GEO.03", 37], // TYT Geometri / Çokgenler
  ["TYT.GEO.04", 38], // TYT Geometri / Dörtgenler
  ["TYT.GEO.05", 39], // TYT Geometri / Çember ve Daire
  ["TYT.GEO.06", 40], // TYT Geometri / Analitik Geometri
  ["TYT.GEO.07", 41], // TYT Geometri / Katı Cisimler
  ["TYT.KIM.01", 51], // TYT Kimya / Kimya Bilimi
  ["TYT.KIM.02", 52], // TYT Kimya / Atom ve Periyodik Sistem
  ["TYT.KIM.03", 53], // TYT Kimya / Kimyasal Türler Arası Etkileşimler
  ["TYT.KIM.04", 54], // TYT Kimya / Maddenin Halleri
  ["TYT.KIM.05", 55], // TYT Kimya / Doğa ve Kimya
  ["TYT.KIM.06", 56], // TYT Kimya / Kimyanın Temel Kanunları
  ["TYT.KIM.07", 57], // TYT Kimya / Mol Kavramı
  ["TYT.KIM.08", 58], // TYT Kimya / Kimyasal Tepkimeler
  ["TYT.KIM.09", 59], // TYT Kimya / Karışımlar
  ["TYT.KIM.10", 60], // TYT Kimya / Asitler - Bazlar - Tuzlar
  ["TYT.MAT.01", 16], // TYT Matematik / Temel Kavramlar
  ["TYT.MAT.02", 17], // TYT Matematik / Sayı Basamakları
  ["TYT.MAT.03", 18], // TYT Matematik / Bölme ve Bölünebilme
  ["TYT.MAT.04", 19], // TYT Matematik / EBOB - EKOK
  ["TYT.MAT.05", 20], // TYT Matematik / Rasyonel Sayılar
  ["TYT.MAT.06", 21], // TYT Matematik / Basit Eşitsizlikler
  ["TYT.MAT.07", 22], // TYT Matematik / Mutlak Değer
  ["TYT.MAT.08", 23], // TYT Matematik / Üslü Sayılar
  ["TYT.MAT.09", 24], // TYT Matematik / Köklü Sayılar
  ["TYT.MAT.10", 25], // TYT Matematik / Çarpanlara Ayırma
  ["TYT.MAT.11", 26], // TYT Matematik / Denklem Çözme
  ["TYT.MAT.12", 27], // TYT Matematik / Oran - Orantı
  ["TYT.MAT.13", 28], // TYT Matematik / Problemler
  ["TYT.MAT.14", 29], // TYT Matematik / Kümeler
  ["TYT.MAT.15", 30], // TYT Matematik / Fonksiyonlar
  ["TYT.MAT.16", 31], // TYT Matematik / Permütasyon
  ["TYT.MAT.17", 32], // TYT Matematik / Kombinasyon
  ["TYT.MAT.18", 33], // TYT Matematik / Olasılık
  ["TYT.MAT.19", 34], // TYT Matematik / Veri - İstatistik
  ["TYT.TAR.01", 68], // TYT Tarih / Tarih ve Zaman
  ["TYT.TAR.02", 69], // TYT Tarih / İnsanlığın İlk Dönemleri
  ["TYT.TAR.03", 70], // TYT Tarih / Orta Çağ’da Dünya
  ["TYT.TAR.04", 71], // TYT Tarih / İlk ve Orta Çağlarda Türk Dünyası
  ["TYT.TAR.05", 72], // TYT Tarih / İslam Medeniyetinin Doğuşu
  ["TYT.TAR.06", 73], // TYT Tarih / Türklerin İslamiyet’i Kabulü
  ["TYT.TAR.07", 74], // TYT Tarih / Osanlı Tarihi
  ["TYT.TAR.08", 75], // TYT Tarih / Milli Mücadele
  ["TYT.TAR.09", 76], // TYT Tarih / Atatürkçülük ve Cumhuriyet
  ["TYT.TUR.01", 5], // TYT Türkçe / Sözcükte Anlam
  ["TYT.TUR.02", 6], // TYT Türkçe / Cümlede Anlam
  ["TYT.TUR.03", 7], // TYT Türkçe / Paragrafta Anlam
  ["TYT.TUR.04", 8], // TYT Türkçe / Ses Bilgisi
  ["TYT.TUR.05", 9], // TYT Türkçe / Yazım Kuralları
  ["TYT.TUR.06", 10], // TYT Türkçe / Noktalama İşaretleri
  ["TYT.TUR.07", 11], // TYT Türkçe / Sözcük Türleri
  ["TYT.TUR.08", 12], // TYT Türkçe / Fiiller
  ["TYT.TUR.09", 13], // TYT Türkçe / Cümlenin Ögeleri
  ["TYT.TUR.10", 14], // TYT Türkçe / Cümle Türleri
  ["TYT.TUR.11", 15], // TYT Türkçe / Anlatım Bozukluğu
  ["AYT.BIY.01", 153], // AYT Biyoloji / Sinir Sistemi
  ["AYT.BIY.02", 154], // AYT Biyoloji / Endokrin Sistem
  ["AYT.BIY.03", 155], // AYT Biyoloji / Destek ve Hareket Sistemi
  ["AYT.BIY.04", 156], // AYT Biyoloji / Sindirim Sistemi
  ["AYT.BIY.05", 157], // AYT Biyoloji / Dolaşım Sistemi
  ["AYT.BIY.06", 158], // AYT Biyoloji / Solunum Sistemi
  ["AYT.BIY.07", 159], // AYT Biyoloji / Boşaltım Sistemi
  ["AYT.BIY.08", 160], // AYT Biyoloji / Üreme Sistemi
  ["AYT.BIY.09", 161], // AYT Biyoloji / Komünite ve Popülasyon Ekolojisi
  ["AYT.BIY.10", 162], // AYT Biyoloji / Genetik
  ["AYT.BIY.11", 163], // AYT Biyoloji / Canlılar ve Çevre
  ["AYT.BIY.12", 164], // AYT Biyoloji / Fotosentez
  ["AYT.BIY.13", 165], // AYT Biyoloji / Hücresel Solunum
  ["AYT.BIY.14", 166], // AYT Biyoloji / Bitki Biyolojisi
  ["AYT.COG1.01", 187], // AYT Coğrafya-1 / Doğal Sistemler
  ["AYT.COG1.02", 188], // AYT Coğrafya-1 / Beşerî Sistemler
  ["AYT.COG1.03", 189], // AYT Coğrafya-1 / Ekonomik Faaliyetler
  ["AYT.COG1.04", 190], // AYT Coğrafya-1 / Çevre ve Toplum
  ["AYT.COG2.01", 211], // AYT Coğrafya-2 / Doğal Sistemler
  ["AYT.COG2.02", 212], // AYT Coğrafya-2 / Beşerî Sistemler
  ["AYT.COG2.03", 213], // AYT Coğrafya-2 / Küresel Ortam: Bölgeler ve Ülkeler
  ["AYT.COG2.04", 214], // AYT Coğrafya-2 / Ekonomik Faaliyetler
  ["AYT.COG2.05", 215], // AYT Coğrafya-2 / Çevre ve Toplum
  ["AYT.FIZ.01", 132], // AYT Fizik / Vektörler
  ["AYT.FIZ.02", 133], // AYT Fizik / Kuvvet ve Hareket
  ["AYT.FIZ.03", 134], // AYT Fizik / İş - Güç - Enerji
  ["AYT.FIZ.04", 135], // AYT Fizik / İtme ve Momentum
  ["AYT.FIZ.05", 136], // AYT Fizik / Tork ve Denge
  ["AYT.FIZ.06", 137], // AYT Fizik / Elektrik ve Manyetizma
  ["AYT.FIZ.07", 138], // AYT Fizik / Dalga Mekaniği
  ["AYT.FIZ.08", 139], // AYT Fizik / Optik
  ["AYT.FIZ.09", 140], // AYT Fizik / Modern Fizik
  ["AYT.FIZ.10", 141], // AYT Fizik / Modern Fiziğin Teknolojideki Uygulamaları
  ["AYT.GEO.01", 111], // AYT Geometri / Üçgenler
  ["AYT.GEO.02", 112], // AYT Geometri / Dörtgenler
  ["AYT.GEO.03", 113], // AYT Geometri / Çokgenler
  ["AYT.GEO.04", 114], // AYT Geometri / Çember ve Daire
  ["AYT.GEO.05", 115], // AYT Geometri / Analitik Geometri
  ["AYT.GEO.06", 116], // AYT Geometri / Katı Cisimler
  ["AYT.KIM.01", 142], // AYT Kimya / Modern Atom Teorisi
  ["AYT.KIM.02", 143], // AYT Kimya / Gazlar
  ["AYT.KIM.03", 144], // AYT Kimya / Sıvı Çözeltiler
  ["AYT.KIM.04", 145], // AYT Kimya / Kimyasal Tepkimelerde Enerji
  ["AYT.KIM.05", 146], // AYT Kimya / Kimyasal Tepkimelerde Hız
  ["AYT.KIM.06", 147], // AYT Kimya / Kimyasal Denge
  ["AYT.KIM.07", 148], // AYT Kimya / Asit - Baz Dengesi
  ["AYT.KIM.08", 149], // AYT Kimya / Çözünürlük Dengesi
  ["AYT.KIM.09", 150], // AYT Kimya / Elektrokimya
  ["AYT.KIM.10", 151], // AYT Kimya / Organik Kimya
  ["AYT.KIM.11", 152], // AYT Kimya / Enerji Kaynakları ve Bilimsel Gelişmeler
  ["AYT.MAT.01", 98], // AYT Matematik / Fonksiyonlar
  ["AYT.MAT.02", 99], // AYT Matematik / Polinomlar
  ["AYT.MAT.03", 100], // AYT Matematik / İkinci Dereceden Denklemler
  ["AYT.MAT.04", 101], // AYT Matematik / Parabol
  ["AYT.MAT.05", 102], // AYT Matematik / İkinci Dereceden Eşitsizlikler
  ["AYT.MAT.06", 103], // AYT Matematik / Trigonometri
  ["AYT.MAT.07", 104], // AYT Matematik / Logaritma
  ["AYT.MAT.08", 105], // AYT Matematik / Diziler
  ["AYT.MAT.09", 106], // AYT Matematik / Limit
  ["AYT.MAT.10", 107], // AYT Matematik / Türev
  ["AYT.MAT.11", 108], // AYT Matematik / İntegral
  ["AYT.MAT.13", 110], // AYT Matematik / Çemberin Analitiği
  ["AYT.TAR1.01", 167], // AYT Tarih-1 / Tarih ve Zaman
  ["AYT.TAR1.02", 168], // AYT Tarih-1 / İnsanlığın İlk Dönemleri
  ["AYT.TAR1.03", 169], // AYT Tarih-1 / Orta Çağ’da Dünya
  ["AYT.TAR1.04", 170], // AYT Tarih-1 / İlk ve Orta Çağlarda Türk Dünyası
  ["AYT.TAR1.05", 171], // AYT Tarih-1 / İslam Medeniyetinin Doğuşu
  ["AYT.TAR1.06", 172], // AYT Tarih-1 / Türklerin İslamiyet’i Kabulü ve İlk Türk İslam Devletleri
  ["AYT.TAR1.07", 173], // AYT Tarih-1 / Yerleşme ve Devletleşme Sürecinde Selçuklu Türkiyesi
  ["AYT.TAR1.08", 174], // AYT Tarih-1 / Beylikten Devlete Osmanlı Siyaseti
  ["AYT.TAR1.09", 175], // AYT Tarih-1 / Dünya Gücü Osmanlı
  ["AYT.TAR1.10", 176], // AYT Tarih-1 / Sultan ve Osmanlı Merkez Teşkilatı
  ["AYT.TAR1.11", 177], // AYT Tarih-1 / Klasik Çağda Osmanlı Toplum Düzeni
  ["AYT.TAR1.12", 178], // AYT Tarih-1 / Değişen Dünya Dengeleri Karşısında Osmanlı Siyaseti
  ["AYT.TAR1.13", 179], // AYT Tarih-1 / Değişim Çağında Avrupa ve Osmanlı
  ["AYT.TAR1.14", 180], // AYT Tarih-1 / Uluslararası İlişkilerde Denge Stratejisi
  ["AYT.TAR1.15", 181], // AYT Tarih-1 / Devrimler Çağında Değişen Devlet ve Toplum İlişkileri
  ["AYT.TAR1.16", 182], // AYT Tarih-1 / Sermaye ve Emek
  ["AYT.TAR1.17", 183], // AYT Tarih-1 / 19. ve 20. Yüzyılda Değişen Gündelik Hayat
  ["AYT.TAR1.18", 184], // AYT Tarih-1 / 20. Yüzyıl Başlarında Osmanlı Devleti ve Dünya
  ["AYT.TAR1.19", 185], // AYT Tarih-1 / Millî Mücadele
  ["AYT.TAR1.20", 186], // AYT Tarih-1 / Atatürkçülük ve Türk İnkılabı
  ["AYT.TAR2.01", 191], // AYT Tarih-2 / Tarih ve Zaman
  ["AYT.TAR2.02", 192], // AYT Tarih-2 / İnsanlığın İlk Dönemleri
  ["AYT.TAR2.03", 193], // AYT Tarih-2 / İlk ve Orta Çağlarda Türk Dünyası
  ["AYT.TAR2.04", 194], // AYT Tarih-2 / İslam Medeniyetinin Doğuşu
  ["AYT.TAR2.05", 195], // AYT Tarih-2 / Türklerin İslamiyet’i Kabulü ve İlk Türk İslam Devletleri
  ["AYT.TAR2.06", 196], // AYT Tarih-2 / Yerleşme ve Devletleşme Sürecinde Selçuklu Türkiyesi
  ["AYT.TAR2.07", 197], // AYT Tarih-2 / Beylikten Devlete Osmanlı Siyaseti
  ["AYT.TAR2.08", 198], // AYT Tarih-2 / Dünya Gücü Osmanlı
  ["AYT.TAR2.09", 199], // AYT Tarih-2 / Beylikten Devlete Osmanlı Medeniyeti
  ["AYT.TAR2.10", 200], // AYT Tarih-2 / Değişen Dünya Dengeleri Karşısında Osmanlı Siyaseti
  ["AYT.TAR2.11", 201], // AYT Tarih-2 / Değişim Çağında Avrupa ve Osmanlı
  ["AYT.TAR2.12", 202], // AYT Tarih-2 / Uluslararası İlişkilerde Denge Stratejisi
  ["AYT.TAR2.13", 203], // AYT Tarih-2 / 20. Yüzyıl Başlarında Osmanlı Devleti ve Dünya
  ["AYT.TAR2.14", 204], // AYT Tarih-2 / Millî Mücadele
  ["AYT.TAR2.15", 205], // AYT Tarih-2 / Atatürkçülük ve Türk İnkılabı
  ["AYT.TAR2.16", 206], // AYT Tarih-2 / İki Savaş Arasındaki Dönemde Türkiye ve Dünya
  ["AYT.TAR2.17", 207], // AYT Tarih-2 / II. Dünya Savaşı Sürecinde Türkiye ve Dünya
  ["AYT.TAR2.18", 208], // AYT Tarih-2 / II. Dünya Savaşı Sonrasında Türkiye ve Dünya
  ["AYT.TAR2.19", 209], // AYT Tarih-2 / Toplumsal Devrim Çağında Dünya ve Türkiye
  ["AYT.TAR2.20", 210], // AYT Tarih-2 / 21. Yüzyılın Eşiğinde Türkiye ve Dünya
  ["AYT.TUR.01", 117], // AYT Türk Dili ve Edebiyatı / Güzel Sanatlar ve Edebiyat
  ["AYT.TUR.02", 118], // AYT Türk Dili ve Edebiyatı / Metin Türleri
  ["AYT.TUR.03", 119], // AYT Türk Dili ve Edebiyatı / Şiir Bilgisi
  ["AYT.TUR.04", 120], // AYT Türk Dili ve Edebiyatı / Söz Sanatları
  ["AYT.TUR.05", 121], // AYT Türk Dili ve Edebiyatı / İslamiyet Öncesi Türk Edebiyatı
  ["AYT.TUR.06", 122], // AYT Türk Dili ve Edebiyatı / Geçiş Dönemi Edebiyatı
  ["AYT.TUR.07", 123], // AYT Türk Dili ve Edebiyatı / Halk Edebiyatı
  ["AYT.TUR.08", 124], // AYT Türk Dili ve Edebiyatı / Divan Edebiyatı
  ["AYT.TUR.09", 125], // AYT Türk Dili ve Edebiyatı / Tanzimat Edebiyatı
  ["AYT.TUR.10", 126], // AYT Türk Dili ve Edebiyatı / Servetifünun Edebiyatı
  ["AYT.TUR.11", 127], // AYT Türk Dili ve Edebiyatı / Fecriati Edebiyatı
  ["AYT.TUR.12", 128], // AYT Türk Dili ve Edebiyatı / Millî Edebiyat
  ["AYT.TUR.13", 129], // AYT Türk Dili ve Edebiyatı / Cumhuriyet Dönemi Şiiri
  ["AYT.TUR.14", 130], // AYT Türk Dili ve Edebiyatı / Cumhuriyet Dönemi Roman ve Hikâye
  ["AYT.TUR.15", 131], // AYT Türk Dili ve Edebiyatı / Dünya Edebiyatı ve Edebî Akımlar
]);

/**
 * Maarif kodlu kalıplar (KİM.10.2.7, MAT.9.1.3 …): panelde bu kod biçiminde kazanım yok, konu üreticinin `MAARIF_UNIT`
 * tablosundan (kazanım metni + kalıbın kaynak sınavıyla elle eşlendi, 02.11; belirsiz üçü kullanıcı kararı).
 */
export const AIG_MAARIF_TOPIC_MAP: ReadonlyMap<string, number> = new Map([
  ["KİM.9.1.8", 52], // TYT.KIM.02 · TYT Kimya / Atom ve Periyodik Sistem
  ["KİM.9.2.10", 54], // TYT.KIM.04 · TYT Kimya / Maddenin Halleri
  ["KİM.10.1.7", 56], // TYT.KIM.06 · TYT Kimya / Kimyanın Temel Kanunları
  ["KİM.10.1.9", 143], // AYT.KIM.02 · AYT Kimya / Gazlar
  ["KİM.10.1.10", 143], // AYT.KIM.02 · AYT Kimya / Gazlar
  ["KİM.10.1.11", 143], // AYT.KIM.02 · AYT Kimya / Gazlar
  ["KİM.10.2.7", 144], // AYT.KIM.03 · AYT Kimya / Sıvı Çözeltiler
  ["KİM.10.2.8", 144], // AYT.KIM.03 · AYT Kimya / Sıvı Çözeltiler
  ["KİM.11.1.4", 145], // AYT.KIM.04 · AYT Kimya / Kimyasal Tepkimelerde Enerji
  ["FİZ.9.3.2", 47], // TYT.FIZ.06 · TYT Fizik / Basınç
  ["FİZ.9.4.2", 46], // TYT.FIZ.05 · TYT Fizik / Isı - Sıcaklık - Genleşme
  ["FİZ.9.4.3", 46], // TYT.FIZ.05 · TYT Fizik / Isı - Sıcaklık - Genleşme
  ["FİZ.10.3.4", 48], // TYT.FIZ.07 · TYT Fizik / Elektrik ve Manyetizma
  ["MAT.9.1.3", 20], // TYT.MAT.05 · TYT Matematik / Rasyonel Sayılar
  ["MAT.9.1.4", 16], // TYT.MAT.01 · TYT Matematik / Temel Kavramlar
  ["MAT.9.2.3", 28], // TYT.MAT.13 · TYT Matematik / Problemler
  ["MAT.9.6.1", 34], // TYT.MAT.19 · TYT Matematik / Veri - İstatistik
  ["MAT.10.3.2", 19], // TYT.MAT.04 · TYT Matematik / EBOB - EKOK
  ["MAT.10.3.3", 18], // TYT.MAT.03 · TYT Matematik / Bölme ve Bölünebilme
  ["MAT.10.4.2", 101], // AYT.MAT.04 · AYT Matematik / Parabol
  ["MAT.10.4.6", 102], // AYT.MAT.05 · AYT Matematik / İkinci Dereceden Eşitsizlikler
  ["MAT.10.7.1", 33], // TYT.MAT.18 · TYT Matematik / Olasılık
  ["MAT.11.3.5", 104], // AYT.MAT.07 · AYT Matematik / Logaritma
  ["MAT.11.3.7", 98], // AYT.MAT.01 · AYT Matematik / Fonksiyonlar
  ["COĞ.9.3.3", 80], // TYT.COG.04 · TYT Coğrafya / İklim Bilgisi
]);

/** Aynı Maarif kodunu taşıyıp başka konuya düşen kalıplar (üretici `MODEL_UNIT`): kalıp adı → konu. */
const AIG_MODEL_TOPIC_MAP: ReadonlyMap<string, number> = new Map([
  ["ardisik-basamak", 17], // TYT.MAT.02 · TYT Matematik / Sayı Basamakları
]);

/**
 * Kalıbın konusu elle mi verildi? Öyleyse kazanım kodu soruya uymuyor demektir; kodla bulunan kazanım da yanlış olur
 * (30.12: "ardisik-basamak" MAT.9.1.4 ile "gerçek sayıların işlem özellikleri" kazanımına bağlanıyordu).
 */
export function hasModelTopicOverride(model: string | null | undefined): boolean {
  return !!model && AIG_MODEL_TOPIC_MAP.has(model);
}

/** Felsefe grubu kodu (AYT.MANTIK.K1185) konu kimliğini kendisi taşır: K’den sonraki sayı "AYT Felsefe Grubu" konusudur. */
const PHILOSOPHY_CODE = /^AYT\.(?:FELSEFE|PSIKOLOJI|SOSYOLOJI|MANTIK)\.K(\d+)$/;
const PHILOSOPHY_TOPIC_MIN = 1163; // Felsefeyi Tanıma
const PHILOSOPHY_TOPIC_MAX = 1185; // Sembolik Mantık

const YKS_UNIT_CODE = /^((?:TYT|AYT)\.[A-Z0-9]+\.\d{2})(?:\.\d+)?$/;

/**
 * Kazanımı eşleşmeyen AIG sorusunun panel konusu; bilinmiyorsa undefined (soru panele gitmez). Sıra: kalıp istisnası →
 * dondurulmuş kod listesi → Maarif kodu → felsefe grubu → ünite.
 */
export function aigTopicId(code: string, model?: string | null): number | undefined {
  const byModel = model ? AIG_MODEL_TOPIC_MAP.get(model) : undefined;
  if (byModel !== undefined) return byModel;
  const exact = AIG_TOPIC_MAP.get(code) ?? AIG_MAARIF_TOPIC_MAP.get(code);
  if (exact !== undefined) return exact;
  const philosophy = PHILOSOPHY_CODE.exec(code);
  if (philosophy) {
    const topicId = Number(philosophy[1]);
    return topicId >= PHILOSOPHY_TOPIC_MIN && topicId <= PHILOSOPHY_TOPIC_MAX ? topicId : undefined;
  }
  const unit = YKS_UNIT_CODE.exec(code)?.[1];
  return unit ? AIG_UNIT_TOPIC_MAP.get(unit) : undefined;
}
