import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const result = await esbuild.build({
  entryPoints: [path.join(ROOT, 'web', 'app.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  minify: true,
  target: ['es2020'],
});

const jsCode = result.outputFiles[0].text;
const template = fs.readFileSync(path.join(ROOT, 'web', 'template.html'), 'utf8');
const html = template.replace('<!--APP_SCRIPT-->', () => `<script>${jsCode}</script>`);

fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'dist', 'app.html'), html, 'utf8');
console.log(`Built dist/app.html (${Buffer.byteLength(html, 'utf8')} bytes)`);
