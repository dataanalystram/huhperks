/**
 * Branded, self-contained HTML error pages for non-API paths (a missing asset, an unhandled error).
 * Inline styles only (style-src allows 'unsafe-inline'); no scripts, no external requests, no request details echoed.
 */
import { UI } from '../../shared/ui-ids';

const COPY: Record<404 | 500, { title: string; body: string }> = {
  404: { title: "We couldn't find that page", body: 'The link may be old or mistyped. If a shop gave you a QR code, scan it again.' },
  500: { title: 'Something went wrong on our side', body: 'Nothing you did caused this. Please try again in a moment.' },
};

export function errorPageHtml(status: 404 | 500): string {
  const c = COPY[status];
  return `<!doctype html>
<html lang="en-IE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${c.title} · HuhPerks</title>
<link rel="icon" href="/brand/favicon.svg" type="image/svg+xml">
<style>
:root{color-scheme:light}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4efe6;color:#1e1a16;font:400 17px/1.5 Figtree,system-ui,-apple-system,'Segoe UI',sans-serif;padding:24px;box-sizing:border-box}
main{max-width:30rem;text-align:left}
.mark{display:flex;align-items:center;gap:10px;font-weight:800;letter-spacing:-.01em;margin-bottom:40px}
.code{font:600 13px/1 ui-monospace,'SF Mono',Menlo,Consolas,monospace;color:#5e554b;letter-spacing:.08em;text-transform:uppercase}
h1{font:600 clamp(28px,6vw,40px)/1.1 'Iowan Old Style','Palatino Linotype',Palatino,Georgia,serif;margin:12px 0 16px}
p{margin:0 0 28px;color:#5e554b}
a.btn{display:inline-flex;align-items:center;min-height:48px;padding:0 22px;border-radius:999px;background:#1e1a16;color:#fbf8f2;text-decoration:none;font-weight:600}
a.btn:focus-visible{outline:3px solid #2b59c3;outline-offset:3px}
</style></head>
<body><main id="main">
<div class="mark"><svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#1E1A16"/><circle cx="16" cy="16" r="9.5" fill="none" stroke="#F4EFE6" stroke-width="2.2" stroke-dasharray="3.2 2.2"/><path d="M11.5 16.4l3 3 6-6.6" fill="none" stroke="#E2552D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>HuhPerks</div>
<div class="code">Error ${status}</div>
<h1>${c.title}</h1>
<p>${c.body}</p>
<a class="btn" href="/" data-hp-id="${UI.notFound.public.home}">Go to HuhPerks</a>
</main></body></html>`;
}

export function errorPage(status: 404 | 500, method = 'GET'): Response {
  return new Response(method === 'HEAD' ? null : errorPageHtml(status), {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}
