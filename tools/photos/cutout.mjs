// Removes the background from every picture in a folder.  node cutout.mjs <folder with node_modules> <in> <out> [part of]
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const [, , lib, inD, outD, part = '0', of = '1'] = process.argv;
const { removeBackground } = createRequire(path.resolve(lib, 'x.js'))('@imgly/background-removal-node');
fs.mkdirSync(outD, { recursive: true });
for (const f of fs.readdirSync(inD).sort().filter((_, i) => i % +of === +part)) {
  const out = path.join(outD, f.replace(/\.\w+$/, '.png')); if (fs.existsSync(out)) continue;
  const type = { webp: 'image/webp', png: 'image/png' }[f.split('.').pop()] ?? 'image/jpeg';
  try { const b = await removeBackground(new Blob([fs.readFileSync(path.join(inD, f))], { type }), { model: 'medium', output: { format: 'image/png' } }); fs.writeFileSync(out, Buffer.from(await b.arrayBuffer())); }
  catch (e) { console.log('failed', f, e.message); }
}
