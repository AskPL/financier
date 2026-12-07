import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const www = path.join(root, 'www');
const buildNum = Number(process.env.GITHUB_RUN_NUMBER || 0);

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });

const files = [
  'index.html',
  'styles.css',
  'core.js',
  'app.js',
  'sw.js',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png'
];

for (const file of files) {
  const src = path.join(root, file);
  if (!fs.existsSync(src)) continue;
  const dst = path.join(www, file);
  if (file === 'app.js' && buildNum > 0) {
    const code = fs.readFileSync(src, 'utf8').replace('0 /*__BUILD_NUM__*/', String(buildNum));
    fs.writeFileSync(dst, code, 'utf8');
  } else {
    fs.copyFileSync(src, dst);
  }
}

console.log(`Prepared Capacitor www/ with ${files.length} files (Financier 3.7.1, build #${buildNum}).`);
