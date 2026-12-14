import type { IncomingMessage, ServerResponse } from "http";
import { createApp } from "../server/app";

type NodeHandler = (req: IncomingMessage, res: ServerResponse) => void;

let appPromise: Promise<NodeHandler> | undefined;

/**
 * One Express app per function instance. A cold start builds it once; warm
 * invocations reuse it, including the pg pool inside storage/auth.
 */
function getApp(): Promise<NodeHandler> {
  appPromise ??= createApp()
    .then(({ app }) => app as unknown as NodeHandler)
    .catch((err) => {
      appPromise = undefined;
      throw err;
    });
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  // vercel.json forwards the matched path as ?__path=... so Express still sees
  // /api/... even if the rewrite destination replaces the request URL.
  const [pathname, search = ""] = (req.url ?? "/").split("?");
  const query = new URLSearchParams(search);
  const forwarded = query.get("__path");
  if (forwarded !== null) {
    query.delete("__path");
    const rest = query.toString();
    req.url = `/api/${forwarded}${rest ? `?${rest}` : ""}`;
  } else if (pathname === "/api/index") {
    req.url = "/api";
  }

  const app = await getApp();
  return app(req, res);
}
