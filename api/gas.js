// Vercel Serverless Function Proxy -> Cloudflare Worker (D1) atau Google Apps Script (Fallback/Rollback)
// Atur Environment Variable DB_TARGET = "cloudflare" di Vercel untuk memakai Cloudflare D1,
// atau ubah ke "gas" kapan saja untuk rollback instan ke Google Sheets.

const ALLOWED_ORIGINS = new Set([
  'https://inspectionworkspace.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
]);

const BLOCKED_PUBLIC_ACTIONS = new Set([
  'bulkSeedBatch'
]);

function resolveAllowedOrigin(origin) {
  if (!origin) return 'https://inspectionworkspace.vercel.app';
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  if (/^https:\/\/inspectionworkspace(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return origin;
  return '';
}

export default async function handler(req, res) {
  const reqOrigin = String(req.headers.origin || '').trim();
  const allowedOrigin = resolveAllowedOrigin(reqOrigin);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    if (reqOrigin && !allowedOrigin) {
      return res.status(403).end();
    }
    return res.status(200).end();
  }

  if (reqOrigin && !allowedOrigin) {
    return res.status(403).json({ ok: false, error: 'Forbidden: Origin tidak diizinkan.' });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed. Gunakan POST.' });
  }

  const dbTarget = String(process.env.DB_TARGET || 'gas').toLowerCase().trim();
  const useCloudflare = dbTarget === 'cloudflare' && Boolean(process.env.CF_WORKER_URL);

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const action = String(body.action || '').trim();
    const args = Array.isArray(body.args) ? body.args : [];

    if (!action) {
      return res.status(400).json({ ok: false, error: 'Parameter action wajib diisi.' });
    }
    if (BLOCKED_PUBLIC_ACTIONS.has(action)) {
      return res.status(403).json({ ok: false, error: 'Action ini tidak diizinkan melalui proxy publik.' });
    }

    if (useCloudflare) {
      const cfUrl = process.env.CF_WORKER_URL;
      const cfSecret = process.env.CF_API_SECRET || '';
      const upstreamRes = await fetch(cfUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-API-Secret': cfSecret
        },
        body: JSON.stringify({ action, args })
      });

      const text = await upstreamRes.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (_parseErr) {
        return res.status(502).json({
          ok: false,
          error: 'Respon dari Cloudflare Worker bukan JSON valid.'
        });
      }
      return res.status(upstreamRes.ok ? 200 : upstreamRes.status).json(data);
    }

    // Mode GAS (default / rollback)
    const gasUrl = process.env.GAS_WEBAPP_URL;
    const gasSecret = process.env.PWA_API_SECRET || '';

    if (!gasUrl) {
      return res.status(500).json({
        ok: false,
        error: 'Environment Variable GAS_WEBAPP_URL belum diatur di Vercel Project Settings.'
      });
    }

    const upstreamRes = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: action,
        args: args,
        secret: gasSecret
      }),
      redirect: 'follow'
    });

    const text = await upstreamRes.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (_parseErr) {
      return res.status(502).json({
        ok: false,
        error: 'Respon dari Google Apps Script bukan JSON valid. Pastikan Deployment GAS sudah versi terbaru (Anyone).'
      });
    }

    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}
