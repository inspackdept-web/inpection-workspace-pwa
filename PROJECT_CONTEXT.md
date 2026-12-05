# Project Context — Inspection Workspace PWA (PT KCI)

> File referensi konteks proyek untuk `inspection-workspace-pwa`.  
> **Terakhir dipetakan:** 2026-12-04  
> **Lokasi Folder:** `c:\Users\reyhan\Desktop\Inspection Workspace\inspection-workspace-pwa`  
> **URL Produksi:** `https://inspectionworkspace.vercel.app`

---

## 1. Ringkasan Proyek & Arsitektur

**Inspection Workspace PWA** adalah aplikasi web operasional & monitoring PT KCI berbasis **100% Free Stack** (vanilla HTML/CSS/JS tanpa framework build step) yang menyatukan **4 modul utama** dalam satu antarmuka PWA (desktop sidebar + mobile/tablet-portrait floating bottom dock).

### Alur Request & Backend
```
Browser / PWA (public/*.html + public/pwa-bridge.js)
  └─ Polyfill google.script.run -> POST /api/gas
       └─ Vercel Serverless Proxy (api/gas.js)
            ├─ [DB_TARGET="cloudflare" (Aktif)] -> Cloudflare Worker (inspection-workspace-api)
            │    ├─ Cloudflare D1 Database (inspection_db)
            │    ├─ GAS Helper (callGas): parse Excel, export DOCX Success Rate
            │    └─ Cron Nightly Backup 23:00 WIB (0 16 * * * UTC) -> GAS syncFromCloudflareD1
            └─ [DB_TARGET="gas" (Fallback/Rollback)] -> Google Apps Script Web App
```

### Keamanan & Akses
- **CORS Allowlist:** `https://inspectionworkspace.vercel.app`, preview `https://inspectionworkspace-*.vercel.app`, serta `localhost` / `127.0.0.1`.
- **Auth Proxy → Worker:** Header `X-API-Secret` (`CF_API_SECRET`) diverifikasi secara timing-safe di Worker.
- **Proteksi Seed:** Action `bulkSeedBatch` diblokir di proxy publik (`api/gas.js`) dan memerlukan header `X-Admin-Seed-Secret` (`ADMIN_SEED_SECRET`) jika dipanggil langsung ke Worker.

---

## 2. Empat Modul Utama (Workspace Tabs)

`public/index.html` bertindak sebagai shell utama (sekaligus halaman **Success Rate**) yang memuat 3 modul lain di dalam `<iframe>` dengan cache-busting query string:

| Modul | File Frontend | Versi Query di `index.html` | Menu Navigasi | Ringkasan Fitur |
| :--- | :--- | :--- | :--- | :--- |
| **1. Daily Report** | `public/daily-report.html` | `?v=14` | Dashboard, Input Data, Rekap Tahunan, Histori Report | Input harian per kalender, import Excel, analisa problem & loss time per line/mesin/part/shift, highlight kuning (`jcMismatch`) jika `job_running` tidak cocok dengan Timeline Job Change resmi, auto-sync ke Plan PM saat `Part Change = YES`. |
| **2. Success Rate** | `public/index.html` | (Host utama) | Dashboard, Input Data, Histori Data, Unduh Grafik, Alamat HTML | Monitoring sampling harian per line (`11, 12, 14, 21, 22, 24`) & shift, input manual / upload Excel / auto-sampling 23 URL mesin FP, komentar grafik, export laporan `.docx` (mendukung filter mode `ALL`, `DJ1_OFF` hanya line 21/22/24, `DJ2_OFF` hanya line 11/12/14). |
| **3. Plan PM** | `public/pm.html` | `?v=19` | Dashboard, Jadwal PM, Analisa PM, Master Part, Riwayat PM | Penjadwalan Preventive Maintenance per line/mesin/part, badge alert global (`globalPmTabBadge`), kategori part kustom (`Mechanical`, `Electrical`, `IPS`, `Laser Print`, + kustom), sinkronisasi otomatis dari histori `part_change = YES` Daily Report. |
| **4. Job Change** | `public/job-change.html` | `?v=32` | Dashboard, Master Job, Database, Riwayat | Form serah terima Job Change digital + mode `Plan JC` (`planned`) & `Form JC` (`completed`), rumus Success Rate `× 3` dengan routing otomatis `MCAL4` (SWA/SSD) & `MULTI4` (BHA/BSA), Dashboard Gantt Timeline per line (`11–24`) terhubung dengan SR & Daily Report, Print PDF & Export Excel `.xlsx` berlogo PT KCI. Spec lengkap ada di `docs/superpowers/specs/2026-12-01-job-change-design.md`. |

---

## 3. Skema Database Cloudflare D1 (`inspection_db`)

- **Worker:** `inspection-workspace-api` (`cloudflare-worker/wrangler.jsonc`)
- **D1 Binding:** `DB` (`database_id: fe87f8e7-12b3-482b-8d42-33c7e7928767`)
- **Schema file:** `cloudflare-worker/schema.sql` (+ tabel `jc_records` & auto-migration di `cloudflare-worker/src/index.js`)

| Tabel | Fungsi |
| :--- | :--- |
| `daily_reports` | Data Daily Report lintas bulan & tahun (`period`, `report_date`, `shift`, `line`, `machine`, `job_running`, `parts`, `part_change`, `problem`, `action`, `loss_time`). |
| `sr_days` | Rekap harian Success Rate (`date_key`, `total_samples`, `total_failures`, `success_rate`, `detail_rows`). |
| `sr_details` | Detail Success Rate per `line`, `source_area`, `shift` (`input_03/13/23`, `failed_03/13/23`). |
| `sr_comments` | Komentar grafik harian/per-line (`date_key`, `chart_type`, `line`, `comment`). |
| `app_config` | Konfigurasi aplikasi termasuk daftar 23 URL mesin FP dan `PM_CUSTOM_CATEGORIES`. |
| `sync_queue` | Antrean entitas yang berubah (`daily_period`, `sr_day`, `sr_comments_year`, `pm_snapshot`, `jc_snapshot`) untuk backup malam anti-duplikat jam 23:00 WIB ke Google Sheets. |
| `pm_schedules` | Jadwal PM aktif per `line`, `machine`, `part`, `interval_days`, `lead_days`, `last_pm_date`, `due_date`. |
| `pm_logs` | Riwayat pelaksanaan PM (manual maupun otomatis `Auto (Daily Report)`). |
| `pm_custom_parts` | Master part PM beserta `default_interval_days` dan `category`. |
| `jc_records` | Record serah terima & rencana Job Change (`status`: `'completed' \| 'planned'`, data JSON mesin/baris/CID/setup/validasi, statistik SR). |

---

## 4. Struktur Direktori & File Kunci

```text
inspection-workspace-pwa/
├── api/
│   └── gas.js                        # Vercel Serverless Proxy (Cloudflare Worker / GAS rollback)
├── cloudflare-worker/
│   ├── src/index.js                  # Backend utama Cloudflare Worker (~2.700 baris: Daily, SR, PM, JC, Cron)
│   ├── schema.sql                    # Skema tabel D1 (Daily, SR, Config, Sync Queue, PM)
│   ├── wrangler.jsonc                # Konfigurasi Worker, D1 binding, Cron "0 16 * * *" (23:00 WIB)
│   ├── gas-sync-receiver.gs          # Kode penerima backup malam untuk ditempel di GAS
│   ├── convert-xlsx-to-sql.ps1       # Utilitas konversi Excel ke SQL seed
│   └── upload-excel-to-d1.ps1        # Utilitas upload data Excel ke D1
├── docs/superpowers/specs/
│   └── 2026-12-01-job-change-design.md  # Spec desain lengkap Project 4 (Job Change)
├── gas-backend/
│   ├── Code.gs                       # Backup/referensi GAS lengkap (+ addon PWA)
│   └── Code-PWA-Addon.gs             # Addon doPost() untuk kompatibilitas API PWA
├── public/
│   ├── index.html                    # Shell PWA utama + Modul Success Rate (terakhir diupdate 2026-12-04)
│   ├── daily-report.html             # Modul Daily Report (iframe)
│   ├── pm.html                       # Modul Plan Maintenance (iframe)
│   ├── job-change.html               # Modul Job Change (iframe)
│   ├── pwa-bridge.js                 # Polyfill google.script.run, SW v9, CSS responsive & floating dock mobile
│   ├── sw.js                         # Service Worker v9 (pass-through, hapus cache lama v1-v8)
│   ├── manifest.json                 # Web App Manifest PWA
│   ├── icon.svg                      # Ikon PWA
│   └── kci-logo.png                  # Logo PT KCI (UI, Print PDF, Export Excel)
├── package.json                      # Script npm `sync` -> sync-from-gas.ps1
├── sync-from-gas.ps1                 # Script sinkronisasi dari folder GAS asli (legacy)
├── vercel.json                       # Rewrite `/api/gas` & header `no-cache`
└── PROJECT_CONTEXT.md                # Dokumen konteks proyek ini
```

---

## 5. Konvensi & Catatan Penting

1. **Master Line & Mesin:**
   - Line operasional: `11`, `12`, `14`, `21`, `22`, `24`, serta `Resort` (khusus Daily Report).
   - Mesin `ICK` (tanpa nomor) difilter otomatis di sisi UI (`pwa-bridge.js`) agar tidak muncul di daftar pilihan mesin Line 14/21/24, meskipun record historis lama di DB tetap diterima.
2. **Cache Busting & Service Worker:**
   - `vercel.json` menerapkan `Cache-Control: no-cache, no-store, must-revalidate`.
   - `public/sw.js` saat ini versi `v9` (pass-through agar tidak menyebabkan masalah redirect/cache iframe).
   - Saat mengubah `daily-report.html`, `pm.html`, `job-change.html`, atau `pwa-bridge.js`, pastikan menaikkan nomor versi query (`?v=...`) di `public/index.html` (dan di tag `<script src="/pwa-bridge.js?v=...">`).
3. **Integrasi Lintas Modul:**
   - **Daily Report → Plan PM:** Menyimpan `saveDailyInput` atau `saveImport` dengan `partChange = "YES"` otomatis memperbarui `pm_schedules` dan mencatat log `Auto (Daily Report)` di `pm_logs`.
   - **Job Change → Daily Report (Pasif):** `getPeriodRecords` menandai `jcMismatch: true` jika `job_running` tidak cocok dengan Job aktif di `jc_records` (`completed`), lalu `daily-report.html` memberi highlight kuning tanpa mengubah data.
   - **Daily Report & Success Rate → Job Change:** `getJcBootstrapData` menarik metrik SR harian/rata-rata (`sr_details`) dan problem/loss time (`daily_reports`) untuk ditampilkan pada Gantt Timeline & Detail Modal Job Change.
4. **Environment Variables yang Diperlukan:**
   - **Vercel:** `DB_TARGET` (`cloudflare` atau `gas`), `CF_WORKER_URL`, `CF_API_SECRET`, `GAS_WEBAPP_URL`, `PWA_API_SECRET`.
   - **Cloudflare Worker:** `DB` (D1 binding), `CF_API_SECRET`, `ADMIN_SEED_SECRET`, `GAS_WEBAPP_URL`, `PWA_API_SECRET`.
5. **Status Perubahan Terakhir (per 2026-12-04):**
   - `public/index.html` & `cloudflare-worker/src/index.js` baru diperbarui hari ini (termasuk dukungan mode line `DJ1_OFF` / `DJ2_OFF` pada export Docx Success Rate dan sinkronisasi versi iframe `daily v14`, `pm v19`, `jc v32`, `pwa-bridge v13`).
   - `public/job-change.html` terakhir diperbarui 2026-12-03.
   - `browser-extension` baru diperbarui ke **v1.7.4** hari ini (2026-12-04 15:11).

---

## 6. Pendamping: Browser Extension (`../browser-extension`)

- **Lokasi:** `c:\Users\reyhan\Desktop\Inspection Workspace\browser-extension`
- **Nama:** `GAS Local Intranet Bridge (10.72.x.x & Ignition)`
- **Versi:** `1.7.4` (Manifest V3)
- **File:** `manifest.json`, `background.js` (Service Worker), `content.js` (Content Script bridge `window.postMessage` ↔ `chrome.runtime.sendMessage`)
- **Fungsi Utama:**
  1. **Fetch Intranet Lokal (`FETCH_LOCAL_URL` → `GAS_FETCH_LOCAL_URL`):** Mengambil HTML sampling langsung dari IP lokal mesin FP (`10.72.7.23–28`) untuk auto-sampling Success Rate.
  2. **Auto-Capture Ignition Monitoring (`CAPTURE_IGNITION_LINES` → `GAS_CAPTURE_IGNITION_LINES`):**
     - Membuka/fokus tab `http://10.72.9.21:8088/data/perspective/client/PTKCI/ce/insp-integ-monitoring` di jendela browser normal (kompatibel dengan **Edge PWA standalone** maupun Chrome).
     - Berpindah antar line (`DJ11, DJ12, DJ14, DJ21, DJ22, DJ24` atau subset sesuai mode `DJ1_OFF`/`DJ2_OFF`), menunggu render/spinner, menghitung `cropMeta`, dan mengambil screenshot JPEG (`quality: 92`).
     - **Deteksi Alarm Integrity FP (v1.7.4 — `detectIgnitionAlarms`):** Membaca tombol/pill merah & tabel matrix (`FP1–FP6` × channel `BHA, CID, FTA, OBS, OLG, OSD, SVC, SWA`) lalu mengembalikan daftar `alarms` untuk keterangan otomatis di laporan Word (`.docx`).
  3. **Auto-Reinject:** Saat ekstensi reload/install, `background.js` otomatis menyuntik ulang `content.js` ke tab `*.vercel.app`, `script.google.com`, `googleusercontent.com`, dan `localhost`.

