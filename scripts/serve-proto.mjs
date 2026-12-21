#!/usr/bin/env node
/**
 * npm run proto — serves Ram's chatgpt/ prototype (chatgpt/dist, static, browser-only practice flows) on
 * http://localhost:4173. It is the visual reference the app's card code is ported from (see AGENTS.md, card parity).
 * Env: PROTO_PORT (default 4173). Node built-ins only, works on every OS.
 */
import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib/local.mjs';

const DIR = path.join(ROOT, 'chatgpt', 'dist');
const PORT = Number(process.env.PROTO_PORT ?? 4173);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

http
  .createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    let p = path.normalize(path.join(DIR, decodeURIComponent(url.pathname)));
    if (!p.startsWith(DIR)) { res.writeHead(403).end(); return; }
    if (existsSync(p) && statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!existsSync(p)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(p)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(p).pipe(res);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`chatgpt/ prototype on http://localhost:${PORT}  (Ctrl+C to stop)`));
