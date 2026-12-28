/**
 * PC FASTER storefront gateway.
 *
 * The React source under frontend/src is kept unchanged. The Vite build is served
 * as independently cacheable files from the repository's generated dist/ tree.
 * API and CSRF requests are forwarded through the matching environment's service
 * binding, keeping browser requests same-origin.
 *
 * Once Workers Static Assets is enabled for this Worker, fetchStatic() can be
 * replaced by env.ASSETS.fetch(request) without changing frontend routes.
 */
// Pin the static origin to the exact commit that contains the verified Vite build.
// This prevents a mutable branch URL or an upstream CDN cache from mixing builds.
const FRONTEND_BUILD = "70f649b60ae8ba135d81ec2b250825747746143e";
const FRONTEND_BASE =
  "https://raw.githubusercontent.com/i-mahdi2002/pc-faster-cloudflare/" +
  FRONTEND_BUILD + "/frontend/dist";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
};

function contentType(path) {
  const match = /\.[a-z0-9]+$/i.exec(path);
  return match ? MIME_TYPES[match[0].toLowerCase()] || "application/octet-stream" : "application/octet-stream";
}

function isApiPath(pathname) {
  return pathname === "/api" || pathname.startsWith("/api/") ||
    pathname === "/sanctum" || pathname.startsWith("/sanctum/");
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function securityHeaders(headers) {
  const next = new Headers(headers);

  // GitHub raw-content responses can include a restrictive CSP containing
  // "sandbox". Forwarding that policy would disable scripts for this HTML app.
  // Remove origin-owned CSP headers and apply a policy for this same-origin SPA.
  next.delete("Content-Security-Policy");
  next.delete("Content-Security-Policy-Report-Only");
  next.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https:",
      "worker-src 'self' blob:",
      "media-src 'self' blob: https:",
      "form-action 'self' https:",
    ].join("; ")
  );
  next.set("X-Content-Type-Options", "nosniff");
  next.set("Referrer-Policy", "strict-origin-when-cross-origin");
  next.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next.set("X-Frame-Options", "SAMEORIGIN");
  return next;
}

async function fetchStatic(request, ctx) {
  const incoming = new URL(request.url);
  let pathname;
  try {
    pathname = decodeURIComponent(incoming.pathname);
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  if (pathname.includes("\\") || pathname.includes("\0") ||
      pathname.split("/").some(part => part === "." || part === "..")) {
    return new Response("Bad Request", { status: 400 });
  }

  let filePath = pathname === "/" ? "/index.html" : pathname;
  const hasExtension = /\.[a-z0-9]+$/i.test(filePath);
  const immutable = filePath.startsWith("/assets/") && /-[A-Za-z0-9_-]{6,}\./.test(filePath);

  // Ignore tracking/query parameters when caching the same static file.
  const cacheUrl = new URL(filePath, incoming.origin);
  cacheUrl.searchParams.set("__build", FRONTEND_BUILD);
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) {
    // Re-apply our response policy on cache hits as well. This also repairs
    // older cached HTML that may still contain the upstream GitHub "sandbox" CSP.
    return new Response(cached.body, {
      status: cached.status,
      statusText: cached.statusText,
      headers: securityHeaders(cached.headers),
    });
  }

  async function getFromOrigin(path) {
    const target = FRONTEND_BASE + path.split("/").map((part, i) => i ? encodeURIComponent(part) : "").join("/");
    return fetch(target, { headers: { Accept: "*/*" } });
  }

  let upstream = await getFromOrigin(filePath);

  // Hash-based client-side routes and non-file navigation use the SPA shell.
  if (!upstream.ok && !hasExtension && request.method !== "HEAD") {
    filePath = "/index.html";
    upstream = await getFromOrigin(filePath);
  }

  if (!upstream.ok) {
    return new Response("PC FASTER asset not found.", {
      status: upstream.status === 404 ? 404 : 502,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const isHtml = filePath.endsWith(".html");
  const headers = securityHeaders(upstream.headers);
  headers.set("Content-Type", contentType(filePath));
  headers.set(
    "Cache-Control",
    immutable
      ? "public, max-age=31536000, s-maxage=31536000, immutable"
      : isHtml
        ? "no-store, max-age=0, must-revalidate"
        : "public, max-age=60, s-maxage=300, stale-while-revalidate=600"
  );

  const response = new Response(request.method === "HEAD" ? null : upstream.body, {
    status: 200,
    headers,
  });

  // HTML is deliberately never cached: every navigation must see the current
  // bootstrap/fallback document. Hashed assets remain safely cacheable.
  if (!isHtml) ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (isApiPath(url.pathname)) {
      return env.API.fetch(request);
    }

    if (url.pathname === "/healthz") {
      try {
        const probe = await env.API.fetch(new Request(new URL("/api/v1/categories", request.url), {
          method: "GET",
          headers: { Accept: "application/json" },
        }));
        return json({
          storefront: "ok",
          api: probe.ok ? "ok" : "unhealthy",
          api_status: probe.status,
          static_origin: "github-build-output",
        }, probe.ok ? 200 : 503);
      } catch {
        return json({ storefront: "ok", api: "unreachable" }, 503);
      }
    }

    // Serve a lightweight tab icon so browsers do not receive a noisy 404.
    if (url.pathname === "/favicon.ico" || url.pathname === "/favicon.svg") {
      const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8b5cf6"/><stop offset="1" stop-color="#ec4899"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="#171421"/><path d="M13 14h25a13 13 0 0 1 0 26H27v10H13V14zm14 12v4h11a2 2 0 0 0 0-4H27z" fill="url(#g)"/><path d="M43 40h8v10h-8z" fill="#fff"/></svg>';
      return new Response(icon, {
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }

    try {
      return await fetchStatic(request, ctx);
    } catch (error) {
      console.error(JSON.stringify({ service: "pc-faster-storefront", error: String(error) }));
      return new Response("PC FASTER storefront could not be reached.", {
        status: 502,
        headers: { "Cache-Control": "no-store" },
      });
    }
  },
};
