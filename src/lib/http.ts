import { ConfigError } from "./env";

export function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Reads a small JSON body; returns null on anything malformed or oversized. */
export async function readJson(req: Request, maxBytes = 4096): Promise<unknown | null> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxBytes) return null;
  const text = await req.text();
  if (text.length > maxBytes) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Maps thrown errors to safe responses. Details go to the server log, never to the browser. */
export function failure(e: unknown) {
  if (e instanceof ConfigError) {
    console.error("[config]", e.message);
    return json(503, { error: "Reminders are not set up on this server yet." });
  }
  console.error("[push]", e);
  return json(500, { error: "Something went wrong. Please try again." });
}
