# Piyale Handover — Şantiye Eksik Takibi

Şantiyede eksik takibi için sade, Excel satırı mantığında çalışan web uygulaması.

## Özellikler

- **Excel tarzı satır girişi:** Doğrudan hücrelere tıklayarak yazma (`Tab` ile yan hücreye, `Enter` ile alt satıra geçme).
- **Sütunlar:** No, İsim / Eksik Tanımı, İlgili Kısım, Blok, Kat, Malzeme Var mı?, Proje Hazır mı?, Engel Var mı?, Durum.
- **Önce Engel Giderme:** `Engel Var mı?` sütunu **Var** seçildiğinde satırın hemen altında engel açıklama alanı açılır. Engel giderildi olarak işaretlenmeden eksik tamamlanmaz.
- **Otomatik Kayıt:** Girilen veriler tarayıcıda (`localStorage`) otomatik saklanır.
- **Filtreleme & Arama:** Tümü, Engelli, Malzeme / Proje Eksik, Devam Eden ve Tamamlanan filtreleri.
- **Excel (CSV) İndir & Yazdır:** Türkçe karakter destekli CSV dışa aktarma ve yazdırma görünümü.

## Kullanım

`index.html` dosyasını doğrudan tarayıcıda açabilir veya GitHub Pages üzerinden yayınlayabilirsiniz.
