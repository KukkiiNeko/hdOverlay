/* =========================================================================
   HD2 Order-Vermittler (Cloudflare Worker)
   Liest die öffentliche Order-Seite hd2clans.com/operation/<CODE> und gibt
   die Statistik als JSON zurück – im selben Format wie der frühere Endpunkt
   /api/public/operation/<CODE>, damit das Overlay unverändert weiterarbeitet.

   Aufruf:  https://<dein-worker>.workers.dev/op/C2591
   Antwort wird 60 s zwischengespeichert (schont hd2clans.com).
   ========================================================================= */

const CONTACT = "hd2-stream-overlay (github.com/KukkiiNeko/hdOverlay)";
const CACHE_S = 60;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: cors() });
    const m = /^\/op\/([A-Za-z]\d{1,6})\/?$/.exec(url.pathname);
    if (!m) return json({ error: "Aufruf: /op/<CODE>, z. B. /op/C2591" }, 404);
    const code = m[1].toUpperCase();

    const cache = caches.default;
    const key = new Request(`https://cache.local/op/${code}`);
    const hit = await cache.match(key);
    if (hit) return hit;

    let res;
    try {
      const r = await fetch(`https://hd2clans.com/operation/${code}`, {
        headers: { "User-Agent": `Mozilla/5.0 (compatible; ${CONTACT})`, "Accept": "text/html" },
        redirect: "follow",
      });
      const html = await r.text();
      if (/Just a moment|cf-chl-|challenge-form/i.test(html) && !/metricNames/.test(html))
        res = json({ available: false, opcode: code, error: "hd2clans.com blockiert den Abruf (Cloudflare-Prüfung)" }, 502);
      else if (r.status === 404 || !/metricNames/.test(html))
        res = json({ available: false, opcode: code, error: `Order ${code} nicht gefunden` }, 404);
      else if (!r.ok)
        res = json({ available: false, opcode: code, error: `hd2clans.com ${r.status}` }, 502);
      else
        res = json({ available: true, opcode: code, ...parseOperation(html, code) }, 200);
    } catch (e) {
      res = json({ available: false, opcode: code, error: String(e && e.message || e) }, 502);
    }
    if (res.status === 200 || res.status === 404) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  },
};

function cors() {
  return { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS" };
}
function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...cors(), "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${CACHE_S}` },
  });
}

/* ------------------------------ Auslesen ------------------------------ */
export function parseOperation(html, code) {
  const dec = s => s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  const text = s => dec(String(s || "").replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
  const num = s => { const n = Number(String(s || "").replace(/[^\d.\-]/g, "")); return Number.isFinite(n) ? n : null; };
  const jsonVar = name => {
    const m = new RegExp(`const ${name} = (\\{[\\s\\S]*?\\}|\\[[\\s\\S]*?\\]);\\s*\\n`).exec(html);
    if (!m) return null;
    try { return JSON.parse(m[1]); } catch (e) { return null; }
  };
  // Wert unter einem Label in den Status-Kacheln: <div>Label</div> <span …>Wert</span>
  const field = label => {
    const m = new RegExp(`>\\s*${label}\\s*</div>\\s*<span[^>]*>([\\s\\S]*?)</span>`).exec(html);
    return m ? text(m[1]) : null;
  };
  // Zahl über einem Label: <div …>6</div> <div …>Helldivers Signed Up</div>
  const stat = label => {
    const m = new RegExp(`>([\\d.,]+)</div>\\s*<div[^>]*>\\s*${label}\\s*</div>`).exec(html);
    return m ? num(m[1]) : null;
  };

  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html);
  const title = /<title>([\s\S]*?)<\/title>/.exec(html);
  const name = (h1 && text(h1[1])) || (title && text(title[1]).replace(/\s*-\s*HD2 Clan Hub Stats\s*$/, "")) || code;

  const br = /id="briefingText"[^>]*>([\s\S]*?)<\/div>/.exec(html);
  const briefing = br ? dec(br[1].replace(/<\/p>\s*<p[^>]*>/g, "\n\n").replace(/<br\s*\/?>/g, "\n").replace(/<[^>]*>/g, ""))
    .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : "";

  const status = field("Status");
  const remain = /id="time-remaining-text"[^>]*>([\s\S]*?)</.exec(html);
  let ends_at = null;
  if (remain) {
    const t = text(remain[1]);
    const part = u => { const m = new RegExp(`(\\d+)\\s*${u}`).exec(t); return m ? Number(m[1]) : 0; };
    const ms = ((part("d") * 24 + part("h")) * 60 + part("m")) * 60e3 + part("s") * 1e3;
    if (ms > 0) ends_at = new Date(Date.now() + ms).toISOString();
  }

  // Metriken: Namen + aktuelle Summen aus „Mission Metrics", Ziele aus goalTargets
  const goals = {};
  const gt = /const goalTargets = \{([\s\S]*?)\}/.exec(html);
  if (gt) for (const m of gt[1].matchAll(/(m\d)\s*:\s*([\d.]+|null)/g)) goals[m[1]] = m[2] === "null" ? null : Number(m[2]);
  const metrics = {};
  const mm = html.indexOf("Mission Metrics");
  if (mm >= 0) {
    const block = html.slice(mm, html.indexOf("Detailed Performance Rankings", mm) > 0 ? html.indexOf("Detailed Performance Rankings", mm) : mm + 6000);
    for (const m of block.matchAll(/class="[^"]*metric-(\d)[^"]*">([\s\S]*?)<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/g)) {
      const k = "m" + m[1], total = num(text(m[2])) || 0, goal = goals[k] || null;
      metrics[k] = { label: text(m[3]), total, goal, pct: goal ? Math.min(100, total / goal * 100) : null };
    }
  }
  if (!Object.keys(metrics).length) {
    // Rückfall: Namen aus metricNames, Summen aus der Zeitreihe (stündlich)
    const tl = jsonVar("timelineDataRaw");
    const mn = /const metricNames = \{([\s\S]*?)\};/.exec(html);
    if (mn) for (const m of mn[1].matchAll(/(m\d)\s*:\s*'((?:\\.|[^'\\])*)'/g)) {
      if (!m[2]) continue;
      const k = m[1], arr = tl && tl.datasets && tl.datasets[k] || [], total = arr.length ? Number(arr[arr.length - 1]) || 0 : 0;
      const goal = goals[k] || null;
      metrics[k] = { label: m[2].replace(/\\(.)/g, "$1"), total, goal, pct: goal ? Math.min(100, total / goal * 100) : null };
    }
  }

  // Top-Clans je Metrik aus den stündlichen Clan-Daten
  const hourly = jsonVar("clanHourlyData") || {};
  const clans = jsonVar("clansList") || [];
  const top_clans = {};
  for (const k of Object.keys(metrics)) {
    top_clans[k] = clans.map(c => {
      const arr = (hourly[c.clan_id] || {})[k] || [];
      return { id: Number(c.clan_id), clan_name: c.clan_name, [k]: arr.length ? Number(arr[arr.length - 1]) || 0 : 0 };
    }).sort((a, b) => b[k] - a[k]).slice(0, 5);
  }

  const prefix = code[0].toUpperCase();
  return {
    name,
    briefing,
    status: status || null,
    order_type: prefix === "A" ? "AO" : prefix === "C" ? "CO" : prefix === "S" ? "SO" : null,
    ends_at,
    metrics,
    signups: stat("Helldivers Signed Up"),
    participating_clans: stat("Clans Signed Up"),
    reports: stat("Total Reports"),
    top_clans,
    source: "hd2clans.com/operation/" + code,
  };
}
