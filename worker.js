const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 12;
const ipHits = new Map();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

function allowRequest(ip) {
  const now = Date.now();
  const old = ipHits.get(ip);
  if (!old || now - old.start >= WINDOW_MS) {
    ipHits.set(ip, { start: now, count: 1 });
    if (ipHits.size > 5000) {
      for (const [key, value] of ipHits) {
        if (now - value.start >= WINDOW_MS) ipHits.delete(key);
      }
    }
    return true;
  }
  if (old.count >= MAX_REQUESTS_PER_WINDOW) return false;
  old.count++;
  return true;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      return new Response(null, { status: 204, headers: { "Allow": "GET, POST, OPTIONS" } });
    }

    if (url.pathname === "/api/health") {
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
      const base = String(env.RENDER_ENGINE_URL || "").replace(/\/$/, "");
      if (!base) return json({ ok: false, error: "RENDER_ENGINE_URL is not configured" }, 500);
      try {
        const upstream = await fetch(`${base}/health`, { headers: { "Accept": "application/json" } });
        const data = await upstream.json();
        return json({ proxy: true, upstream: data }, upstream.ok ? 200 : 502);
      } catch {
        return json({ ok: false, error: "Render engine is unavailable. It may be waking from sleep." }, 502);
      }
    }

    if (url.pathname === "/api/analyze") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, { "Allow": "POST, OPTIONS" });
      if (request.headers.get("content-type")?.includes("application/json") !== true) {
        return json({ error: "Content-Type must be application/json" }, 415);
      }
      const length = Number(request.headers.get("content-length") || 0);
      if (length > 16 * 1024) return json({ error: "Request body too large" }, 413);
      if (!env.ENGINE_API_KEY) return json({ error: "Cloudflare secret ENGINE_API_KEY is not configured" }, 500);
      if (!env.RENDER_ENGINE_URL) return json({ error: "RENDER_ENGINE_URL is not configured" }, 500);

      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      if (!allowRequest(ip)) return json({ error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." }, 429, { "Retry-After": "60" });

      let body;
      try {
        const raw = await request.text();
        if (raw.length > 16 * 1024) return json({ error: "Request body too large" }, 413);
        body = JSON.parse(raw);
      } catch {
        return json({ error: "Invalid JSON body" }, 400);
      }
      if (!body || typeof body.fen !== "string" || body.fen.length > 200) {
        return json({ error: "A valid FEN string is required" }, 400);
      }

      const base = String(env.RENDER_ENGINE_URL).replace(/\/$/, "");
      try {
        const upstream = await fetch(`${base}/analyze`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${env.ENGINE_API_KEY}`,
            "Accept": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(85_000),
        });
        const text = await upstream.text();
        return new Response(text, {
          status: upstream.status,
          headers: {
            "Content-Type": upstream.headers.get("Content-Type") || "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      } catch (error) {
        return json({ error: error?.name === "TimeoutError" ? "분석 요청 시간이 초과됐습니다." : "Render 서버에 연결할 수 없습니다. 무료 서버가 깨어나는 중일 수 있습니다." }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  },
};
