import express, { type Request, type Response, type NextFunction } from "express";
import { registerRoutes } from "./routes";
import { createServer } from "http";
import { applyBodyParsers, securityHeaders } from "./security";

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

/**
 * Builds the Express app without binding a port, so the same app can be served
 * by a long-lived process (server/index.ts) or by a Vercel Function (api/index.ts).
 */
export async function createApp() {
  const app = express();
  const httpServer = createServer(app);

  app.use(securityHeaders());
  app.use((_req, res, next) => {
    // cross-origin isolation lets the in-browser model use several CPU threads
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
    next();
  });
  applyBodyParsers(app);

  app.use((req, res, next) => {
    const start = Date.now();
    const path = req.path;
    let capturedJsonResponse: Record<string, any> | undefined = undefined;

    const originalResJson = res.json;
    res.json = function (bodyJson, ...args) {
      capturedJsonResponse = bodyJson;
      return originalResJson.apply(res, [bodyJson, ...args]);
    };

    res.on("finish", () => {
      const duration = Date.now() - start;
      if (path.startsWith("/api")) {
        const logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
        // Response bodies are never logged: they can contain patient data.

        log(logLine);
      }
    });

    next();
  });

  await registerRoutes(httpServer, app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    console.error("Request error:", message);
    if (!res.headersSent) {
      res.status(status).json({ message });
    }
  });

  return { app, httpServer };
}
