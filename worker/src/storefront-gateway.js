/**
 * PC FASTER storefront gateway.
 *
 * The Vite build is bundled into this Worker version through Cloudflare Workers Static Assets.
 * API and CSRF requests are forwarded through the matching Preview service binding,
 * keeping browser requests same-origin.
 */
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

async function fetchStatic(request, env) {
  const url = new URL(request.url);
  const isClientRoute = !/\.[a-z0-9]+$/i.test(url.pathname);
  const servedPath = isClientRoute ? "/index.html" : url.pathname;

  // Use the canonical root URL as the SPA shell. Cloudflare's default HTML
  // handling redirects direct /index.html requests back to /, which would
  // otherwise create a redirect loop when the Worker is first for navigation.
  // Requests for hashed/static files keep their exact URLs for edge delivery.
  const assetRequest = isClientRoute && url.pathname !== "/"
    ? new Request(new URL("/", url), request)
    : request;
  const upstream = await env.ASSETS.fetch(assetRequest);

  const headers = securityHeaders(upstream.headers);
  const expectedType = contentType(servedPath);
  if (expectedType !== "application/octet-stream") {
    // Never trust a stale asset metadata type for executable web resources.
    headers.set("Content-Type", expectedType);
  }

  if (expectedType.startsWith("text/html")) {
    // The storefront shell is a live application entry point. Prevent old
    // text/plain/attachment responses from being replayed by browser or edge
    // caches after an asset deployment.
    headers.set("Content-Disposition", "inline");
    headers.set("Cache-Control", "no-store, no-cache, max-age=0, must-revalidate");
    headers.set("CDN-Cache-Control", "no-store");
    headers.set("Cloudflare-CDN-Cache-Control", "no-store");
    headers.set("Pragma", "no-cache");
    headers.set("Expires", "0");
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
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
          static_origin: "worker-assets",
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
      return await fetchStatic(request, env);
    } catch (error) {
      console.error(JSON.stringify({ service: "pc-faster-storefront", error: String(error) }));
      return new Response("PC FASTER storefront could not be reached.", {
        status: 502,
        headers: { "Cache-Control": "no-store" },
      });
    }
  },
};
