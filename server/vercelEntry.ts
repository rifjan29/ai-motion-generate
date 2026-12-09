import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from './createApp.js';
import { JsonStudioDb } from './jsonFallbackDb.js';

export const maxDuration = 60;

let cachedApp: ReturnType<typeof createApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApp({
      db: new JsonStudioDb(),
      autoHydrateFromSheet: true,
    });
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = getApp();
    return app(req as any, res as any);
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: err?.message || 'Serverless API initialization failed.',
      })
    );
  }
}
