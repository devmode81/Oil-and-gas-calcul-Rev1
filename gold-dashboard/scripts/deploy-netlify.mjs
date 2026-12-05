// Publishes the permanent page (shell/) to Netlify: https://gold-intelligence-app.netlify.app
//   NETLIFY_AUTH_TOKEN=... node scripts/deploy-netlify.mjs
// The page never needs redeploying for UI or data changes: it loads the current app build and data from storage.
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';

const SITE = process.env.NETLIFY_SITE ?? 'gold-intelligence-app.netlify.app';
const TOKEN = process.env.NETLIFY_AUTH_TOKEN ?? 'x';
const root = new URL('../shell/', import.meta.url);
const files = {
  'index.html': readFileSync(new URL('index.html', root)),
  '_headers': Buffer.from('/*\n  Cache-Control: public, max-age=0, must-revalidate\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n'),
};

// minimal zip writer (deflate)
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const local = [], central = [];
let offset = 0;
for (const [name, data] of Object.entries(files)) {
  const comp = deflateRawSync(data), n = Buffer.from(name), crc = crc32(data);
  const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
  local.push(h, n, comp);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
  central.push(c, n);
  offset += 30 + n.length + comp.length;
}
const cd = Buffer.concat(central);
const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
const zip = Buffer.concat([...local, cd, end]);

const r = await fetch(`https://api.netlify.com/api/v1/sites/${SITE}/deploys`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/zip' }, body: zip });
const d = await r.json();
if (!r.ok) throw new Error(`deploy failed: ${r.status} ${JSON.stringify(d).slice(0, 300)}`);
console.log(`deployed ${d.id} (${d.state}) → https://${SITE}`);
