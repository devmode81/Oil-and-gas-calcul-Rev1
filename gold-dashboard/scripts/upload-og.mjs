// Uploads the link-preview image (og.png, 1200x630) used by the shell's Open Graph tags.
import { readFileSync } from 'node:fs';
import { BUCKET, serviceKey, storage } from './lib.mjs';
const file = process.argv[2];
if (!file) throw new Error('usage: node scripts/upload-og.mjs <path/to/og.png>');
const key = await serviceKey();
await storage(key, `object/${BUCKET}/app/og.png`, { method: 'POST', headers: { 'Content-Type': 'image/png', 'x-upsert': 'true', 'cache-control': 'max-age=86400' }, body: readFileSync(file) });
console.log('uploaded app/og.png');
