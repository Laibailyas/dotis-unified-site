import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const path = new URL(request.url).pathname;
      if (
        /^\/api\/(email-send|email-confirm|recovery-send|recovery-confirm|exception|google|personal|lifecycle|cover|manage|settings|inbox|consent|resolve|activate|recover|profile|security|revoke|request|category|block|login|logout|state|invite|enroll|usage|public|submit|choose|proof|review|app-exchange|app-pair-approve)$/.test(
          path,
        )
      ) {
        const origin = import.meta.env["VITE_DOTIS_API_ORIGIN"];
        if (!origin || request.method !== "POST")
          return Response.json({ error: "API unavailable" }, { status: 503 });
        const role = request.headers.get("x-dotis-panel");
        const panel = role === "admin" || role === "user";
        if (!panel && !["/api/usage", "/api/enroll", "/api/public"].includes(path))
          return Response.json({ error: "Missing panel" }, { status: 403 });
        if (
          request.headers.get("sec-fetch-site") === "cross-site" ||
          request.headers.get("content-type") !== "application/json"
        )
          return Response.json({ error: "Invalid origin or format" }, { status: 403 });
        if ((path === "/api/app-exchange" || path === "/api/app-pair-approve") && role !== "user")
          return Response.json({ error: "Use the user dashboard" }, { status: 403 });
        const name = "dotis_" + role;
        const value = request.headers
          .get("cookie")
          ?.split(";")
          .map((x) => x.trim())
          .find((x) => x.startsWith(name + "="))
          ?.slice(name.length + 1);
        const body = await request.arrayBuffer();
        if (body.byteLength > 3000000)
          return Response.json({ error: "File too large" }, { status: 413 });
        const response = await fetch(new URL(path, origin), {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(15000),
          headers: {
            "content-type": "application/json",
            authorization: panel
              ? "Bearer " + (value || "")
              : request.headers.get("authorization") || "",
          },
          body,
        });
        const headers = new Headers({
          "cache-control": "private, no-store",
          "content-type": "application/json",
          "x-content-type-options": "nosniff",
        });
        const setSession = (key: string) =>
          headers.set(
            "Set-Cookie",
            name +
              "=" +
              key +
              "; HttpOnly; Path=/api; SameSite=Strict; Max-Age=" +
              (key ? 28800 : 0) +
              (origin.startsWith("http://127.0.0.1:") ? "" : "; Secure"),
          );
        if ((path === "/api/login" || path === "/api/app-exchange") && response.ok) {
          const result = (await response.json()) as { admin: number; token: string };
          if (Boolean(result.admin) !== (role === "admin"))
            return Response.json({ error: "Use the correct dashboard" }, { status: 403 });
          setSession(result.token);
          return Response.json({ admin: result.admin }, { headers });
        }
        if (panel && (path === "/api/logout" || response.status === 401)) setSession("");
        return new Response(response.body, { status: response.status, headers });
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
