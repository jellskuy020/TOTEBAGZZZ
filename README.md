# TOTEBAGZ — Full-stack e-commerce starter

Project e-commerce totebag menggunakan frontend HTML/CSS/JavaScript, Vercel Functions, Supabase Auth, dan Supabase PostgreSQL. Folder Spring Boot tetap tersedia untuk menjalankan demo lokal.

## Fitur yang sudah disiapkan
- Katalog produk dari Supabase PostgreSQL, pencarian produk, dan keranjang.
- Registrasi/login melalui Supabase Auth; profil dan role disimpan di PostgreSQL.
- Checkout QRIS statis manual, reservasi stok, dan riwayat pesanan.
- TOTEBAGZ Points: setiap Rp10.000 transaksi memperoleh 10 poin; 100 poin ditukar Rp1.000.
- Custom Design Studio: pilihan warna, teks, font, upload gambar, drag gambar, download preview, dan checkout custom item.
- Custom Design Studio menyediakan preview 3D totebag yang dapat diputar; warna, teks, dan artwork dari editor 2D tersinkron ke model.
- Panel customer: edit profil, riwayat pesanan dan status, serta riwayat poin.
- Panel admin: ringkasan omzet/pesanan/customer/produk, daftar customer, update status pesanan, dan tambah/edit/nonaktifkan produk (akses role ADMIN).
- Admin dapat menambah produk dengan foto PNG/JPG/WebP (maks. 2 MB) yang diunggah ke Supabase Storage dan deskripsi produk sendiri.
- Review produk hanya dapat dibuat customer untuk produk dari pesanan yang berstatus `COMPLETED`; rating dan ulasan tampil di detail produk.
- Chat pesanan real-time berbasis polling antara customer dan admin, dipisahkan per nomor pesanan.
- Admin wajib mengisi nomor resi saat mengubah pesanan menjadi `SHIPPED`; nomor resi dan tanggal pengiriman tampil di riwayat pesanan customer.
- Customer dapat memilih JNE, J&T, atau SiCepat saat checkout; ongkir divalidasi server dan ditambahkan ke total pembayaran.
- Seed produk awal dan akun demo admin/customer.

## Menjalankan demo Java lokal

Persyaratan: Java 17+ dan Maven 3.9+. Dari PowerShell:

```powershell
cd D:\game\totebagz-fullstack\backend
$env:SPRING_PROFILES_ACTIVE = "demo"
mvn spring-boot:run
```

Buka `http://localhost:8080`. Data produk dan akun admin akan dibuat otomatis; semua data H2 hilang saat aplikasi dimatikan.

## Deploy hanya dengan Supabase dan Vercel

Vercel meng-host frontend dan API Functions. Supabase menyediakan Auth dan PostgreSQL. Spring Boot tidak perlu dijalankan untuk deployment ini.

1. Pastikan perubahan project sudah di-push ke GitHub.
2. Di Supabase, buka **SQL Editor**, tempel seluruh isi `supabase/schema.sql`, lalu jalankan. Script membuat tabel, trigger profil auth, bucket publik `product-images`, produk awal, dan fungsi transaksi checkout/status pesanan.
3. Pastikan Supabase **Data API** aktif. Aplikasi browser tidak mengakses database langsung; tabel memakai RLS, dan API Vercel memakai service-role key hanya di server.
4. Di Vercel, import repository dan pilih **Root Directory** `frontend`. `frontend/vercel.json` mengatur build frontend dan folder `frontend/api/` berisi serverless API.
5. Tambahkan environment variables di **Vercel → Project Settings → Environment Variables**:
   - `SUPABASE_URL` — Project URL, misalnya `https://<project-ref>.supabase.co`.
   - `SUPABASE_ANON_KEY` — Supabase publishable key (atau legacy anon key).
   - `SUPABASE_SERVICE_ROLE_KEY` — legacy `service_role` secret key dari Supabase API Keys. Key ini hanya dipakai serverless API; jangan pernah menaruhnya di frontend, GitHub, atau chat.
   - `QRIS_STATIC_PAYLOAD` — opsional. Isi dengan payload QRIS statis asli merchant. Kalau tidak diisi, aplikasi memakai payload yang sudah disediakan dari `frontend/assets/qris.jpg`.
6. Deploy/redeploy Vercel. Tes katalog dan registrasi customer.
7. Untuk akun admin, daftar lewat website menggunakan email yang dipilih, lalu di Supabase **SQL Editor** jalankan:
   ```sql
   update public.user_profiles
   set role = 'ADMIN'
   where email = lower('EMAIL_ADMIN_KAMU');
   ```
   Daftar akun customer secara normal lewat website. Role admin tidak bisa dipilih saat registrasi.

Kalau konfirmasi email Supabase aktif, klik link konfirmasi sebelum login dan set **Authentication → URL Configuration → Site URL** ke URL deployment Vercel. Tidak perlu connection string PostgreSQL, password database, Render, atau Supabase Edge Functions untuk deployment ini.

## QRIS statis

Gambar QRIS merchant tersedia di `frontend\assets\qris.jpg` dan ikut di-deploy ke Vercel. Aplikasi memakai `/assets/qris.jpg`; pembayaran bersifat statis dan diverifikasi admin secara manual.

## Akun awal demo lokal

Dengan profil `demo`, aplikasi membuat dua akun berikut jika emailnya belum terdaftar:

| Peran | Email | Password |
|---|---|---|
| Admin | `admin@totebagz.local` | `Admin12345!` |
| Customer | `customer@totebagz.local` | `Customer12345!` |

Kredensial ini hanya untuk profil Java demo lokal. Deployment Vercel/Supabase menggunakan Supabase Auth; buat akun melalui halaman registrasi dan promosikan akun admin lewat SQL seperti di atas.

## Aturan poin
- Perolehan: 10 poin untuk setiap Rp10.000 total setelah diskon.
- Penukaran: 100 poin = Rp1.000.
- Backend memvalidasi saldo poin; frontend tidak menjadi sumber kebenaran.
- Poin penukaran ditahan saat checkout dan dikembalikan jika pesanan menunggu pembayaran dibatalkan.
- Poin perolehan diberikan setelah admin memeriksa transaksi QRIS di akun merchant dan mengubah status menjadi `PAID`.

## Fitur demo vs produksi
- Tampilan marketplace menggunakan gaya premium cream, charcoal, dan sage.
- QRIS menggunakan kode statis: pembeli perlu memasukkan nominal yang tepat, lalu admin memverifikasi pembayaran secara manual. Ini bukan payment gateway dan aplikasi tidak menerima konfirmasi otomatis dari GoPay.
- Status pesanan baru: `PENDING_PAYMENT` → admin verifikasi menjadi `PAID` → `PROCESSING` → `SHIPPED` → `COMPLETED`. Admin dapat membatalkan pesanan yang masih `PENDING_PAYMENT`; stok dan poin yang ditahan akan dikembalikan.
- `PAID_DEMO` tetap didukung untuk pesanan demo lama.

## Catatan penting sebelum produksi
- QRIS statis tidak memverifikasi pembayaran otomatis. Jangan tandai pesanan `PAID` sebelum mengecek transaksi pada aplikasi/akun merchant.
- Untuk pembayaran otomatis, integrasikan API resmi payment provider dan verifikasi callback/webhook bertanda tangan.
- Tambahkan validasi alamat, ongkir, pajak, invoice, pembatalan/refund, dan status fulfillment.
- API admin memeriksa role dari profil Supabase; jangan pernah menonaktifkan RLS atau mengirim service-role key ke browser.
- File desain disimpan sebagai data URL pada detail order; batasi ukuran upload sebelum produksi dan pertimbangkan object storage.
- UI admin tersedia untuk CRUD produk, status pesanan, ringkasan, dan daftar customer.
- Gunakan HTTPS, secrets dari environment/secret manager, backup database, dan monitoring.
- Checkout membuat QRIS dinamis unik berdasarkan nominal pesanan menggunakan konversi TLV/CRC16. Pembayaran tetap memerlukan verifikasi manual admin; QRIS dinamis tidak otomatis memberi status lunas.

## Struktur
- `frontend/` — website dan Vercel Functions
- `supabase/schema.sql` — schema database dan fungsi transaksi
- `backend/` — aplikasi Spring Boot untuk demo lokal (bukan deployment hosted)
