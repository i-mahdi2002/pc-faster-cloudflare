/**
 * PC FASTER single-origin storefront gateway.
 *
 * The React/Vite storefront remains the original, untouched frontend build.
 * Requests for API and CSRF paths are forwarded through a Cloudflare Service
 * Binding to the independent D1-backed store API Worker. All other browser
 * navigation is served from the successful CI build artifact on the repository's
 * raw-content endpoint until Worker Static Assets/R2 upload is enabled.
 *
 * This temporary source origin can later be replaced by Workers Static Assets
 * without changing the frontend or its same-origin API contract.
 */
const FRONTEND_SOURCE =
  "https://raw.githubusercontent.com/i-mahdi2002/pc-faster-cloudflare/cloudflare-development/frontend/dist/index.html";

function isApiPath(pathname) {
  return pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/sanctum" ||
    pathname.startsWith("/sanctum/");
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Keep API/auth requests same-origin for the untouched frontend.
    if (isApiPath(url.pathname)) {
      return env.API.fetch(request);
    }

    // Health check probes the attached API and confirms the D1-backed route.
    if (url.pathname === "/healthz") {
      try {
        const probeUrl = new URL("/api/v1/categories", request.url);
        const probe = await env.API.fetch(new Request(probeUrl, {
          method: "GET",
          headers: { "Accept": "application/json" }
        }));
        return json({
          storefront: "ok",
          api: probe.ok ? "ok" : "unhealthy",
          api_status: probe.status,
          frontend_source: "github-build-artifact"
        }, probe.ok ? 200 : 503);
      } catch {
        return json({ storefront: "ok", api: "unreachable" }, 503);
      }
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { "Allow": "GET, HEAD" }
      });
    }

    try {
      // The HTML is a single-file Vite build (JS, CSS and imported images are bundled).
      // Cloudflare edge cache limits repeat fetches from the source origin.
      const upstream = await fetch(FRONTEND_SOURCE, {
        cf: { cacheEverything: true, cacheTtl: 300 }
      });

      if (!upstream.ok) {
        return new Response("PC FASTER storefront build is temporarily unavailable.", {
          status: 502,
          headers: { "Cache-Control": "no-store" }
        });
      }

      const headers = new Headers(upstream.headers);
      headers.set("Content-Type", "text/html; charset=utf-8");
      headers.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      headers.set("X-Frame-Options", "SAMEORIGIN");
      headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

      return new Response(request.method === "HEAD" ? null : upstream.body, {
        status: 200,
        headers
      });
    } catch (error) {
      console.error(JSON.stringify({
        service: "pc-faster-storefront",
        message: String(error)
      }));
      return new Response("PC FASTER storefront origin could not be reached.", {
        status: 502,
        headers: { "Cache-Control": "no-store" }
      });
    }
  }
};
