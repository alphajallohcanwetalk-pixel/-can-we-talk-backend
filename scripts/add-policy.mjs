// Last publishing step: gives every page in dist a Content Security Policy and a referrer policy (GitHub Pages cannot send headers).
// Inline scripts are allowed by the hash of their text, so markup that slips into a title can never run as a script.
// Usage: node scripts/add-policy.mjs dist
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const DATA = 'https://ppojnjgzrolzjmtblgwf.supabase.co', API = 'https://can-we-talk-backend.onrender.com';
const out = process.argv[2];
for (const file of readdirSync(out, { recursive: true }).map(String).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(path.join(out, file), 'utf8');
  const hashes = [...html.matchAll(/<script(?![^>]*(?:\ssrc=|ld\+json))[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')}'`);
  const policy = [
    "default-src 'self'", `script-src 'self' ${[...new Set(hashes)].join(' ')}`.trim(), "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:", "media-src 'self' data: blob: https:", `connect-src 'self' ${DATA} ${API}`,
    'frame-src https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com', "object-src 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; ');
  writeFileSync(path.join(out, file), html.replace(/<head>(\s*<meta charset="[^"]*">)?/i, (head) => `${head}\n<meta http-equiv="Content-Security-Policy" content="${policy}">\n<meta name="referrer" content="strict-origin-when-cross-origin">`));
}
