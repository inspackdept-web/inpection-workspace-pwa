// PWA Bridge, Polyfill google.script.run, Responsive Mobile/Tablet-Portrait Fix & Floating Icon Pop-up Nav
(function () {
  // ===========================================================================
  // 1. POLYFILL google.script.run -> Vercel Serverless Function (/api/gas)
  // ===========================================================================
  function createGasRunnerChain(state) {
    const current = state || { onSuccess: null, onFailure: null, userObject: null };
    return new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'withSuccessHandler') {
            return function (fn) {
              return createGasRunnerChain({
                onSuccess: fn,
                onFailure: current.onFailure,
                userObject: current.userObject
              });
            };
          }
          if (prop === 'withFailureHandler') {
            return function (fn) {
              return createGasRunnerChain({
                onSuccess: current.onSuccess,
                onFailure: fn,
                userObject: current.userObject
              });
            };
          }
          if (prop === 'withUserObject') {
            return function (obj) {
              return createGasRunnerChain({
                onSuccess: current.onSuccess,
                onFailure: current.onFailure,
                userObject: obj
              });
            };
          }

          return function (...args) {
            const endpoint = window.INSPECTION_API_URL || '/api/gas';
            fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: String(prop), args: args })
            })
              .then(async (res) => {
                const data = await res.json();
                if (!res.ok || !data || data.ok === false) {
                  throw new Error((data && data.error) || 'Gagal memanggil server (' + res.status + ')');
                }
                // Filter otomatis batang 'ICK' (tanpa angka) pada daftar mesin Line 14, 21, 24
                try {
                  const resObj = data.result;
                  const cleanLinesMap = function (linesMap) {
                    if (!linesMap || typeof linesMap !== 'object') return;
                    Object.keys(linesMap).forEach(function (k) {
                      if (Array.isArray(linesMap[k])) {
                        linesMap[k] = linesMap[k].filter(function (m) {
                          return String(m || '').toUpperCase().trim() !== 'ICK';
                        });
                      }
                    });
                  };
                  if (resObj && typeof resObj === 'object') {
                    cleanLinesMap(resObj.lines);
                    if (resObj.initial) cleanLinesMap(resObj.initial.lines);
                    if (resObj.inputOptions) cleanLinesMap(resObj.inputOptions.machines);
                    if (resObj.initial && resObj.initial.inputOptions) cleanLinesMap(resObj.initial.inputOptions.machines);
                  }
                } catch (_e) {}
                if (typeof current.onSuccess === 'function') {
                  current.onSuccess(data.result, current.userObject);
                }
              })
              .catch((err) => {
                if (typeof current.onFailure === 'function') {
                  current.onFailure(err, current.userObject);
                } else {
                  console.error('[PWA GAS Bridge Error]', prop, err);
                }
              });
          };
        }
      }
    );
  }

  if (typeof window.google === 'undefined' || !window.google.script || !window.google.script.run) {
    window.google = window.google || {};
    window.google.script = window.google.script || {};
    window.google.script.run = createGasRunnerChain();
  }

  // Pembersihan Cache Lama (v1-v8) & Registrasi Service Worker PWA v9 (Pass-Through)
  const CURRENT_SW_CACHE = 'inspection-workspace-v9';
  const PURGE_FLAG_KEY = 'pwa_cache_purged_v9';
  if ('serviceWorker' in navigator && window.top === window.self) {
    (async function () {
      try {
        let hadOldCache = false;
        if ('caches' in window) {
          const keys = await caches.keys();
          for (let i = 0; i < keys.length; i++) {
            await caches.delete(keys[i]);
            hadOldCache = true;
          }
        }
        if (localStorage.getItem(PURGE_FLAG_KEY) !== '1') {
          localStorage.setItem(PURGE_FLAG_KEY, '1');
          const regs = await navigator.serviceWorker.getRegistrations();
          for (let i = 0; i < regs.length; i++) {
            await regs[i].unregister();
          }
          if (hadOldCache || regs.length > 0) {
            window.location.reload();
            return;
          }
        }
        const reg = await navigator.serviceWorker.register('/sw.js?v=9');
        if (reg && typeof reg.update === 'function') reg.update();
      } catch (_err) {}
    })();
  }

  // ===========================================================================
  // 2. CSS RESPONSIVE FIX + FLOATING BOTTOM ICON POP-UPS
  //    Aktif pada:
  //    - HP (Portrait & Landscape)
  //    - Tablet (Mode Portrait / Vertikal)
  //    Normal (Sidebar Kiri + Topbar Switcher) pada:
  //    - Tablet (Mode Landscape) & PC / Desktop
  // ===========================================================================
  const RESPONSIVE_CSS = `
    /* -------- LEGEND KOMPLIT & 3 KARTU RINGKASAN KALENDER (SEMUA LAYAR) -------- */
    .cal-legend-complete {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 10px 18px;
      margin: 14px 0 12px;
      padding: 4px 6px;
      color: #607783;
      font-size: 12px;
      font-weight: 600;
    }
    .cal-leg-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }
    .cal-leg-box {
      display: inline-block;
      width: 15px;
      height: 15px;
      border-radius: 4.5px;
      flex: none;
    }
    .cal-leg-box.leg-green {
      background: #e3f5eb;
      border: 1.5px solid #80c7a5;
    }
    .cal-leg-box.leg-red {
      background: #fde8e8;
      border: 1.5px solid #e99b9b;
    }
    .cal-leg-box.leg-empty {
      background: #f8fbfa;
      border: 1.5px solid #dce7e5;
    }
    .cal-leg-box.leg-selected {
      background: #eaf4f8;
      border: 2px solid #137c9b;
    }
    .cal-leg-box.leg-today {
      background: #ffffff;
      border: 2px solid #239879;
    }

    /* Highlight Hari Ini & Dipilih pada Kalender */
    .calendar-day.is-today,
    .input-calendar-day.is-today {
      box-shadow: inset 0 0 0 2px #239879 !important;
    }
    .calendar-day.is-selected,
    .input-calendar-day.is-selected {
      box-shadow: inset 0 0 0 2.2px #137c9b, 0 4px 12px rgba(19, 124, 155, 0.22) !important;
      border-color: #137c9b !important;
    }

    /* 3 Kartu Ringkasan Kalender (HARI TERISI | BELUM TERISI | TOTAL DATA) */
    .cal-summary-cards {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin: 0 0 12px;
      width: 100%;
    }
    .cal-sum-card {
      background: #f2faf6;
      border: 1px solid #d7ece3;
      border-radius: 13px;
      padding: 13px 10px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
    }
    .cal-sum-card strong {
      font-size: 21px;
      font-weight: 850;
      color: #092b3a;
      line-height: 1.15;
      font-variant-numeric: tabular-nums;
    }
    .cal-sum-card small {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.06em;
      color: #607783;
      text-transform: uppercase;
    }

    /* HP Mode Vertikal (Portrait): Grafik Success Rate per Shift & Average per Line Muat Penuh Tanpa Geser Kanan */
    @media (max-width: 600px) and (orientation: portrait) {
      .bar-chart-wrap {
        min-height: 0 !important;
        overflow-x: hidden !important;
      }
      .bar-chart-wrap svg {
        min-width: 0 !important;
        width: 100% !important;
        height: auto !important;
      }
      .cal-legend-complete {
        gap: 8px 12px;
        font-size: 11px;
      }
      .cal-sum-card {
        padding: 10px 6px;
      }
      .cal-sum-card strong {
        font-size: 18px;
      }
      .cal-sum-card small {
        font-size: 9px;
      }
    }

    /* Default (Desktop & Tablet Landscape): Sembunyikan Floating Bottom Nav */
    .pwa-floating-dock,
    .pwa-popup-menu,
    .pwa-popup-proj,
    .pwa-blur-backdrop {
      display: none;
    }

    /* Breakpoint: HP (Portrait & Landscape) + Tablet (Portrait) */
    @media (max-width: 767px),
           (max-width: 1024px) and (orientation: portrait),
           (max-width: 932px) and (max-height: 540px) and (orientation: landscape) {

      html, body {
        overflow-x: hidden !important;
        max-width: 100vw !important;
      }

      /* Sembunyikan Sidebar Atas/Kiri & Project Switcher Topbar */
      .sidebar,
      .topbar .project-switcher,
      .top-controls .project-switcher,
      .topbar-actions .project-switcher {
        display: none !important;
      }

      .app-shell, .shell {
        display: block !important;
        grid-template-columns: 1fr !important;
        width: 100% !important;
        max-width: 100vw !important;
        overflow-x: hidden !important;
      }

      .main {
        padding: 16px 14px 96px !important;
        width: 100% !important;
        max-width: 100vw !important;
        overflow-x: hidden !important;
      }

      /* -------- PERBAIKAN RENTANG TANGGAL & PILIHAN BULAN (SUCCESS RATE) -------- */
      .topbar {
        flex-direction: column !important;
        align-items: stretch !important;
        gap: 10px !important;
        margin-bottom: 14px !important;
        width: 100% !important;
      }

      #dashboardControls.top-controls,
      .top-controls {
        display: grid !important;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
        gap: 8px !important;
        width: 100% !important;
        align-items: end !important;
      }

      #dashCtrlStartWrap,
      #dashCtrlEndWrap,
      .control {
        width: 100% !important;
        min-width: 0 !important;
        max-width: 100% !important;
        margin: 0 !important;
      }

      .control input,
      .control select,
      .input-month-control input,
      #inputCalendarMonth,
      input[type="date"],
      input[type="month"] {
        width: 100% !important;
        min-width: 0 !important;
        max-width: 100% !important;
        height: 42px !important;
        min-height: 42px !important;
        box-sizing: border-box !important;
        font-size: 13px !important;
        padding: 0 12px !important;
        border: 1px solid #dce7e5 !important;
        border-radius: 10px !important;
        background: #ffffff !important;
        color: #102a37 !important;
        box-shadow: 0 3px 12px #143d4808 !important;
      }

      .input-month-control label {
        display: block !important;
        margin-bottom: 5px !important;
        color: #70858d !important;
        font-size: 9px !important;
        font-weight: 850 !important;
        letter-spacing: 0.08em !important;
        text-transform: uppercase !important;
      }

      #presentButton {
        grid-column: 1 / -1 !important;
        width: 100% !important;
        justify-content: center !important;
      }

      /* Kalender Input Data & Histori Data (Pilih Bulan) */
      .calendar-head {
        flex-direction: column !important;
        align-items: stretch !important;
        gap: 10px !important;
        width: 100% !important;
      }

      .calendar-head > .control {
        width: 100% !important;
        min-width: 0 !important;
      }

      .calendar-head-actions {
        display: grid !important;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
        gap: 8px !important;
        width: 100% !important;
      }

      .calendar-head-actions > .control {
        grid-column: 1 / -1 !important;
        width: 100% !important;
        min-width: 0 !important;
      }

      .calendar-head-actions > .button {
        width: 100% !important;
        min-width: 0 !important;
        padding: 0 10px !important;
        font-size: 12px !important;
        text-align: center !important;
        justify-content: center !important;
      }

      /* Menu Unduh Grafik (Pilihan Range Hari - Sampai) */
      .download-range {
        display: grid !important;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
        gap: 8px !important;
        width: 100% !important;
      }

      .download-range > .control {
        width: 100% !important;
        min-width: 0 !important;
      }

      .download-range > .button,
      .download-range > a.button {
        grid-column: 1 / -1 !important;
        width: 100% !important;
        text-align: center !important;
        justify-content: center !important;
      }

      /* -------- PERBAIKAN PILIHAN BULAN (DAILY REPORT) -------- */
      .topbar-actions {
        display: grid !important;
        grid-template-columns: minmax(0, 1fr) auto !important;
        gap: 8px !important;
        width: 100% !important;
        margin-left: 0 !important;
        align-items: end !important;
      }

      .dashboard-period-control {
        width: 100% !important;
        min-width: 0 !important;
        max-width: 100% !important;
      }

      .dashboard-period-control select {
        width: 100% !important;
        min-width: 0 !important;
        max-width: 100% !important;
        box-sizing: border-box !important;
      }

      .input-calendar-head {
        flex-direction: column !important;
        align-items: stretch !important;
        gap: 10px !important;
        width: 100% !important;
      }

      .input-month-control {
        width: 100% !important;
        min-width: 0 !important;
        max-width: 100% !important;
      }

      .input-month-control input {
        width: 100% !important;
        min-width: 0 !important;
        max-width: 100% !important;
        height: 42px !important;
        min-height: 42px !important;
        box-sizing: border-box !important;
      }

      /* -------- TABEL HISTORI REPORT DAILY REPORT (HP VERTIKAL: GESER KANAN RAPI & JELAS) -------- */
      .history-table-wrap,
      .history-table-wrap .table-wrap {
        width: 100% !important;
        overflow-x: auto !important;
        -webkit-overflow-scrolling: touch !important;
        border-radius: 10px !important;
      }

      .history-table-wrap table {
        width: 880px !important;
        min-width: 880px !important;
        table-layout: fixed !important;
        font-size: 11.5px !important;
      }

      .history-table-wrap th,
      .history-table-wrap td {
        padding: 8px 6px !important;
        font-size: 11px !important;
        line-height: 1.35 !important;
        word-break: normal !important;
        overflow-wrap: break-word !important;
      }

      .history-table-wrap th:nth-child(4),
      .history-table-wrap th:nth-child(7),
      .history-table-wrap td:nth-child(6) {
        font-size: 10.5px !important;
        line-height: 1.3 !important;
      }

      /* -------- PAGINATION HISTORI REPORT & DETAIL (HP VERTIKAL: MUAT PENUH & TIDAK KEPOTONG) -------- */
      .detail-pagination,
      #historyPagination {
        flex-direction: column !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 8px !important;
        width: 100% !important;
        max-width: 100% !important;
        margin-top: 12px !important;
      }

      .detail-page-info {
        text-align: center !important;
        width: 100% !important;
        font-size: 11px !important;
      }

      .detail-pagination-pages {
        display: flex !important;
        flex-wrap: wrap !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 4px !important;
        width: 100% !important;
        max-width: 100% !important;
      }

      .detail-pagination button,
      .detail-pagination-pages button {
        padding: 6px 10px !important;
        min-width: 36px !important;
        min-height: 36px !important;
        font-size: 11.5px !important;
        line-height: 1.2 !important;
        border-radius: 8px !important;
        white-space: nowrap !important;
      }

      /* -------- EFEK SCALE RINGAN LAYAR UTAMA SAAT POP-UP AKTIF (BLUR CUKUP DI BACKDROP) -------- */
      body.pwa-nav-blur #dailyWorkspaceContainer,
      body.pwa-nav-blur #pmWorkspaceContainer,
      body.pwa-nav-blur #jcWorkspaceContainer,
      body.pwa-nav-blur #successWorkspaceContainer {
        transform: scale(0.992);
        transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
      }
      #dailyWorkspaceContainer,
      #pmWorkspaceContainer,
      #jcWorkspaceContainer,
      #successWorkspaceContainer {
        transition: transform 0.22s ease;
      }

      .pwa-blur-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        background: rgba(6, 26, 36, 0.42);
        backdrop-filter: blur(7px);
        -webkit-backdrop-filter: blur(7px);
        z-index: 99980;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.26s ease;
      }
      .pwa-blur-backdrop.open {
        opacity: 1;
        pointer-events: auto;
      }

      /* -------- FLOATING BOTTOM DOCK: 2 TOMBOL BULAT ICON-ONLY -------- */
      .pwa-floating-dock {
        display: flex;
        position: fixed;
        left: 16px;
        right: 16px;
        bottom: max(16px, env(safe-area-inset-bottom, 16px));
        z-index: 99995;
        align-items: center;
        justify-content: space-between;
        pointer-events: none;
      }

      .pwa-fab-orb {
        pointer-events: auto;
        width: 54px;
        height: 54px;
        border-radius: 50%;
        background: linear-gradient(145deg, rgba(9, 43, 58, 0.96), rgba(16, 72, 92, 0.96));
        border: 1.5px solid rgba(112, 217, 180, 0.45);
        box-shadow: 0 10px 28px rgba(6, 24, 34, 0.45), inset 0 1px 1px rgba(255, 255, 255, 0.24);
        color: #ffffff;
        display: grid;
        place-items: center;
        cursor: pointer;
        position: relative;
        padding: 0;
        -webkit-tap-highlight-color: transparent;
        transition: transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.25s ease, border-color 0.25s ease;
      }
      .pwa-fab-orb:focus-visible,
      .pwa-popup-item:focus-visible,
      .pwa-proj-btn:focus-visible {
        outline: 2px solid #8cf2c9;
        outline-offset: 3px;
      }
      .pwa-fab-orb::after {
        content: "";
        position: absolute;
        inset: -4px;
        border-radius: 50%;
        border: 1.5px solid rgba(110, 231, 183, 0);
        transform: scale(0.85);
        transition: transform 0.35s ease, border-color 0.35s ease;
        pointer-events: none;
      }
      .pwa-fab-orb:active {
        transform: scale(0.86);
      }
      .pwa-fab-orb.active {
        background: linear-gradient(135deg, #137c9b, #239879);
        border-color: #a7f3d0;
        box-shadow: 0 12px 30px rgba(19, 124, 155, 0.58), 0 0 0 4px rgba(35, 152, 121, 0.24);
      }
      .pwa-fab-orb.active::after {
        border-color: rgba(110, 231, 183, 0.58);
        transform: scale(1.08);
      }

      /* Animasi Ikon Menu Kiri Bawah */
      .pwa-menu-svg {
        width: 23px;
        height: 23px;
        transition: transform 0.38s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      .pwa-fab-orb.active .pwa-menu-svg {
        transform: rotate(90deg) scale(1.08);
      }

      /* Animasi Ikon Project Kanan Bawah (Muter 360 derajat) */
      .pwa-proj-spin {
        width: 26px;
        height: 26px;
        display: grid;
        place-items: center;
        font-size: 20px;
        line-height: 1;
        transition: transform 0.56s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      .pwa-fab-orb.spin-open .pwa-proj-spin {
        transform: rotate(360deg) scale(1.12);
      }

      /* -------- POP-UP MENU KIRI BAWAH (STAGGERED CASCADE) -------- */
      .pwa-popup-menu {
        display: block;
        position: fixed;
        left: 16px;
        bottom: calc(82px + env(safe-area-inset-bottom, 0px));
        width: 230px;
        background: rgba(9, 43, 58, 0.94);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
        border: 1px solid rgba(112, 217, 180, 0.36);
        border-radius: 22px;
        padding: 10px;
        box-shadow: 0 22px 48px rgba(4, 18, 26, 0.58);
        z-index: 99990;
        transform-origin: bottom left;
        transform: scale(0.75) translateY(20px);
        opacity: 0;
        pointer-events: none;
        transition: transform 0.32s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.22s ease;
      }
      .pwa-popup-menu.open {
        transform: scale(1) translateY(0);
        opacity: 1;
        pointer-events: auto;
      }
      .pwa-popup-header {
        padding: 5px 11px 8px;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.14em;
        color: #8ce0c2;
        text-transform: uppercase;
        border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        margin-bottom: 6px;
      }
      .pwa-popup-item {
        width: 100%;
        min-height: 44px;
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 10px 12px;
        margin: 3px 0;
        border-radius: 13px;
        font-size: 13px;
        font-weight: 700;
        color: #d4ece9;
        background: transparent;
        border: 0;
        text-align: left;
        cursor: pointer;
        opacity: 0;
        transform: translateX(-14px) scale(0.94);
        transition: transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.22s ease, background 0.15s ease;
      }
      .pwa-popup-menu.open .pwa-popup-item {
        opacity: 1;
        transform: translateX(0) scale(1);
      }
      .pwa-popup-item:active {
        transform: scale(0.93) !important;
      }
      .pwa-popup-item.active {
        background: linear-gradient(120deg, #137c9b, #239879);
        color: #ffffff;
        box-shadow: 0 6px 16px rgba(19, 124, 155, 0.42);
      }
      .pwa-item-icon {
        width: 28px;
        height: 28px;
        border-radius: 9px;
        background: rgba(255, 255, 255, 0.1);
        display: grid;
        place-items: center;
        font-size: 14px;
        flex: none;
      }
      .pwa-popup-item.active .pwa-item-icon {
        background: rgba(255, 255, 255, 0.22);
      }
      .pwa-item-dot {
        margin-left: auto;
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #8cf2c9;
        box-shadow: 0 0 8px #8cf2c9;
      }

      /* -------- POP-UP PROJECT KANAN BAWAH (ROTATIONAL FAN) -------- */
      .pwa-popup-proj {
        display: block;
        position: fixed;
        right: 16px;
        bottom: calc(82px + env(safe-area-inset-bottom, 0px));
        width: 215px;
        background: rgba(9, 43, 58, 0.94);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
        border: 1px solid rgba(112, 217, 180, 0.36);
        border-radius: 22px;
        padding: 10px;
        box-shadow: 0 22px 48px rgba(4, 18, 26, 0.58);
        z-index: 99990;
        transform-origin: bottom right;
        transform: scale(0.6) rotate(-18deg) translateY(24px);
        opacity: 0;
        pointer-events: none;
        transition: transform 0.38s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.24s ease;
      }
      .pwa-popup-proj.open {
        transform: scale(1) rotate(0deg) translateY(0);
        opacity: 1;
        pointer-events: auto;
      }
      .pwa-proj-btn {
        width: 100%;
        min-height: 44px;
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 11px 12px;
        margin: 3px 0;
        border-radius: 13px;
        font-size: 13px;
        font-weight: 700;
        color: #d4ece9;
        background: transparent;
        border: 0;
        text-align: left;
        cursor: pointer;
        transition: transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.15s ease;
      }
      .pwa-proj-btn:active {
        transform: scale(0.92);
      }
      .pwa-proj-btn.active {
        background: linear-gradient(120deg, #137c9b, #239879);
        color: #ffffff;
        box-shadow: 0 6px 16px rgba(19, 124, 155, 0.42);
      }

      @media (prefers-reduced-motion: reduce) {
        .pwa-fab-orb,
        .pwa-menu-svg,
        .pwa-proj-spin,
        .pwa-popup-menu,
        .pwa-popup-proj,
        .pwa-popup-item,
        .pwa-proj-btn,
        .pwa-blur-backdrop,
        #dailyWorkspaceContainer,
        #pmWorkspaceContainer,
        #jcWorkspaceContainer,
        #successWorkspaceContainer {
          transition: opacity 0.12s ease !important;
          transform: none !important;
        }
      }
    }
  `;

  function injectResponsiveStyle() {
    let style = document.getElementById('pwa-responsive-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'pwa-responsive-style';
      style.textContent = RESPONSIVE_CSS;
    }
    // Selalu pindahkan ke posisi paling akhir agar menang atas semua <style> halaman
    const targetParent = document.body || document.head || document.documentElement;
    if (targetParent && style.parentNode !== targetParent || (targetParent && targetParent.lastElementChild !== style)) {
      targetParent.appendChild(style);
    }
  }

  if (document.head) {
    injectResponsiveStyle();
  }
  document.addEventListener('DOMContentLoaded', injectResponsiveStyle);
  window.addEventListener('load', injectResponsiveStyle);

  // ===========================================================================
  // 3. FLOATING ORBS CONTROLLER (Hanya dipasang di Top Window / index.html)
  // ===========================================================================
  if (window.top === window.self) {
    const svgIcon = (pathD, size = 16) =>
      `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${pathD}</svg>`;

    const ICONS = {
      dashboard: svgIcon('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>'),
      upload:    svgIcon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>'),
      chart:     svgIcon('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>'),
      trend:     svgIcon('<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>'),
      history:   svgIcon('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>'),
      download:  svgIcon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'),
      link:      svgIcon('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
      calendar:  svgIcon('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'),
      wrench:    svgIcon('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'),
      parts:     svgIcon('<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>'),
      database:  svgIcon('<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>'),
      refresh:   svgIcon('<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>')
    };

    const PROJ_ICONS = {
      daily:   svgIcon('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>', 20),
      success: svgIcon('<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>', 20),
      pm:      svgIcon('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>', 20),
      jc:      svgIcon('<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>', 20)
    };

    const MENU_CONFIG = {
      daily: [
        { id: 'dashboard', icon: ICONS.dashboard, label: 'Dashboard' },
        { id: 'import',    icon: ICONS.upload,    label: 'Input Data' },
        { id: 'annual',    icon: ICONS.chart,     label: 'Rekap Tahunan' },
        { id: 'history',   icon: ICONS.history,   label: 'Histori Report' }
      ],
      success: [
        { id: 'dashboard', icon: ICONS.dashboard, label: 'Dashboard' },
        { id: 'input',     icon: ICONS.upload,    label: 'Input Data' },
        { id: 'history',   icon: ICONS.history,   label: 'Histori Data' },
        { id: 'download',  icon: ICONS.download,  label: 'Unduh Grafik' },
        { id: 'urls',      icon: ICONS.link,      label: 'Alamat HTML' }
      ],
      pm: [
        { id: 'dashboard', icon: ICONS.dashboard, label: 'Dashboard' },
        { id: 'schedules', icon: ICONS.calendar,  label: 'Jadwal PM' },
        { id: 'analytics', icon: ICONS.chart,     label: 'Analisa PM' },
        { id: 'parts',     icon: ICONS.parts,     label: 'Master Part' },
        { id: 'logs',      icon: ICONS.history,   label: 'Riwayat PM' }
      ],
      jc: [
        { id: 'dashboard', icon: ICONS.dashboard, label: 'Dashboard' },
        { id: 'master',    icon: ICONS.parts,     label: 'Master Job' },
        { id: 'database',  icon: ICONS.database,  label: 'Database' },
        { id: 'history',   icon: ICONS.history,   label: 'Riwayat' }
      ]
    };

    let activePages = { daily: 'dashboard', success: 'dashboard', pm: 'dashboard', jc: 'dashboard' };

    function getCurrentProject() {
      const jcWrap = document.getElementById('jcWorkspaceContainer');
      if (jcWrap && jcWrap.classList.contains('active')) {
        return 'jc';
      }
      const pmWrap = document.getElementById('pmWorkspaceContainer');
      if (pmWrap && pmWrap.classList.contains('active')) {
        return 'pm';
      }
      const dailyWrap = document.getElementById('dailyWorkspaceContainer');
      if (dailyWrap && dailyWrap.classList.contains('active')) {
        return 'daily';
      }
      return 'success';
    }

    function initFloatingBottomNav() {
      if (document.getElementById('pwaFloatingDock')) return;
      injectResponsiveStyle();

      // Backdrop Blur
      const backdrop = document.createElement('div');
      backdrop.id = 'pwaBlurBackdrop';
      backdrop.className = 'pwa-blur-backdrop';

      // Pop-up Menu Kiri Bawah
      const menuPopup = document.createElement('div');
      menuPopup.id = 'pwaPopupMenu';
      menuPopup.className = 'pwa-popup-menu';
      menuPopup.setAttribute('role', 'menu');
      menuPopup.innerHTML = `
        <div class="pwa-popup-header" id="pwaMenuHeader">MENU DAILY REPORT</div>
        <div id="pwaMenuItems"></div>
      `;

      // Pop-up Project Kanan Bawah
      const projPopup = document.createElement('div');
      projPopup.id = 'pwaPopupProj';
      projPopup.className = 'pwa-popup-proj';
      projPopup.setAttribute('role', 'menu');
      projPopup.innerHTML = `
        <div class="pwa-popup-header">PILIH PROJECT</div>
        <button type="button" data-pwa-proj="daily" class="pwa-proj-btn">
          <span class="pwa-item-icon">${ICONS.chart}</span>
          <span>Daily Report</span>
        </button>
        <button type="button" data-pwa-proj="success" class="pwa-proj-btn">
          <span class="pwa-item-icon">${ICONS.trend}</span>
          <span>Success Rate</span>
        </button>
        <button type="button" data-pwa-proj="pm" class="pwa-proj-btn">
          <span class="pwa-item-icon">${ICONS.wrench}</span>
          <span>Plan PM</span>
        </button>
        <button type="button" data-pwa-proj="jc" class="pwa-proj-btn">
          <span class="pwa-item-icon">${ICONS.refresh}</span>
          <span>Job Change</span>
        </button>
      `;

      // Floating Dock (2 Tombol Bulat Icon-Only)
      const dock = document.createElement('div');
      dock.id = 'pwaFloatingDock';
      dock.className = 'pwa-floating-dock';
      dock.innerHTML = `
        <button type="button" id="pwaMenuFab" class="pwa-fab-orb" aria-label="Buka Menu" aria-expanded="false" aria-controls="pwaPopupMenu">
          <svg class="pwa-menu-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
            <path id="pwaMenuPath1" d="M4 7h16"/>
            <path id="pwaMenuPath2" d="M4 12h16"/>
            <path id="pwaMenuPath3" d="M4 17h11"/>
          </svg>
        </button>
        <button type="button" id="pwaProjFab" class="pwa-fab-orb" aria-label="Pilih Project" aria-expanded="false" aria-controls="pwaPopupProj">
          <span class="pwa-proj-spin" id="pwaProjFabIcon">${PROJ_ICONS.daily}</span>
        </button>
      `;

      document.body.appendChild(backdrop);
      document.body.appendChild(menuPopup);
      document.body.appendChild(projPopup);
      document.body.appendChild(dock);

      const menuFab = document.getElementById('pwaMenuFab');
      const projFab = document.getElementById('pwaProjFab');

      function setMenuIconCross(isCross) {
        document.getElementById('pwaMenuPath1').setAttribute('d', isCross ? 'M6 6l12 12' : 'M4 7h16');
        document.getElementById('pwaMenuPath2').setAttribute('d', isCross ? 'M12 12h0' : 'M4 12h16');
        document.getElementById('pwaMenuPath3').setAttribute('d', isCross ? 'M6 18L18 6' : 'M4 17h11');
      }

      function closeAllPopups() {
        menuPopup.classList.remove('open');
        projPopup.classList.remove('open');
        backdrop.classList.remove('open');
        menuFab.classList.remove('active');
        projFab.classList.remove('active', 'spin-open');
        menuFab.setAttribute('aria-expanded', 'false');
        projFab.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('pwa-nav-blur');
        setMenuIconCross(false);
      }

      function renderPopupState() {
        const proj = getCurrentProject();
        const items = MENU_CONFIG[proj];
        const curPage = activePages[proj] || 'dashboard';

        document.getElementById('pwaMenuHeader').textContent =
          proj === 'daily' ? 'MENU DAILY REPORT' : (proj === 'pm' ? 'MENU PLAN PM' : (proj === 'jc' ? 'MENU JOB CHANGE' : 'MENU SUCCESS RATE'));
        document.getElementById('pwaProjFabIcon').innerHTML = PROJ_ICONS[proj] || PROJ_ICONS.success;

        document.getElementById('pwaMenuItems').innerHTML = items
          .map(
            (m, idx) => `
          <button type="button" data-pwa-menu="${m.id}" style="transition-delay:${idx * 35}ms" class="pwa-popup-item ${
              m.id === curPage ? 'active' : ''
            }">
            <span class="pwa-item-icon">${m.icon}</span>
            <span>${m.label}</span>
            ${m.id === curPage ? '<span class="pwa-item-dot" aria-hidden="true"></span>' : ''}
          </button>
        `
          )
          .join('');

        projPopup.querySelectorAll('[data-pwa-proj]').forEach((btn) => {
          const isAct = btn.getAttribute('data-pwa-proj') === proj;
          btn.classList.toggle('active', isAct);
          const pName = btn.getAttribute('data-pwa-proj');
          const pIcon = pName === 'daily' ? ICONS.chart : (pName === 'pm' ? ICONS.wrench : (pName === 'jc' ? ICONS.refresh : ICONS.trend));
          const pLabel = pName === 'daily' ? 'Daily Report' : (pName === 'pm' ? 'Plan PM' : (pName === 'jc' ? 'Job Change' : 'Success Rate'));
          btn.innerHTML = `
            <span class="pwa-item-icon">${pIcon}</span>
            <span>${pLabel}</span>
            ${isAct ? '<span class="pwa-item-dot" aria-hidden="true"></span>' : ''}
          `;
        });

        document.querySelectorAll('[data-pwa-menu]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const targetMenu = btn.getAttribute('data-pwa-menu');
            activePages[proj] = targetMenu;
            closeAllPopups();

            if (proj === 'daily') {
              const frame = document.getElementById('dailyWorkspaceFrame');
              if (frame && frame.contentWindow && typeof frame.contentWindow.page === 'function') {
                frame.contentWindow.page(targetMenu);
              }
            } else if (proj === 'pm') {
              const frame = document.getElementById('pmWorkspaceFrame');
              if (frame && frame.contentWindow && typeof frame.contentWindow.page === 'function') {
                frame.contentWindow.page(targetMenu);
              }
            } else if (proj === 'jc') {
              const frame = document.getElementById('jcWorkspaceFrame');
              if (frame && frame.contentWindow && typeof frame.contentWindow.page === 'function') {
                frame.contentWindow.page(targetMenu);
              }
            } else {
              if (typeof window.showPage === 'function') {
                window.showPage(targetMenu);
              }
            }
            renderPopupState();
          });
        });
      }

      menuFab.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !menuPopup.classList.contains('open');
        closeAllPopups();
        if (willOpen) {
          renderPopupState();
          menuPopup.classList.add('open');
          backdrop.classList.add('open');
          menuFab.classList.add('active');
          menuFab.setAttribute('aria-expanded', 'true');
          document.body.classList.add('pwa-nav-blur');
          setMenuIconCross(true);
        }
      });

      projFab.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !projPopup.classList.contains('open');
        closeAllPopups();
        if (willOpen) {
          renderPopupState();
          projPopup.classList.add('open');
          backdrop.classList.add('open');
          projFab.classList.add('active', 'spin-open');
          projFab.setAttribute('aria-expanded', 'true');
          document.body.classList.add('pwa-nav-blur');
        }
      });

      projPopup.querySelectorAll('[data-pwa-proj]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const targetProj = btn.getAttribute('data-pwa-proj');
          closeAllPopups();
          if (typeof window.switchProjectTab === 'function') {
            window.switchProjectTab(targetProj);
          }
          renderPopupState();
        });
      });

      backdrop.addEventListener('click', closeAllPopups);
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && (menuPopup.classList.contains('open') || projPopup.classList.contains('open'))) {
          closeAllPopups();
        }
      });

      // Hook ke window.switchProjectTab & window.showPage supaya ikon selalu sinkron
      const origSwitch = window.switchProjectTab;
      if (typeof origSwitch === 'function') {
        window.switchProjectTab = function (tabName) {
          if (tabName === 'pm' || tabName === 'jc') {
            activePages[tabName] = 'dashboard';
          }
          origSwitch(tabName);
          renderPopupState();
        };
      }
      const origShowPage = window.showPage;
      if (typeof origShowPage === 'function') {
        window.showPage = function (pageName) {
          activePages.success = pageName;
          origShowPage(pageName);
          renderPopupState();
        };
      }

      renderPopupState();
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initFloatingBottomNav);
    } else {
      initFloatingBottomNav();
    }
  }
})();
