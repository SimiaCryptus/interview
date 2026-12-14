#!/usr/bin/env node
/**
 * Generate PNG favicons and PWA icons from logo.svg & public/favicon.svg using sharp.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

let sharp;
try {
  sharp = require('sharp');
} catch {
  sharp = require(path.resolve(root, '../../node_modules/sharp'));
}

const logoSvg = readFileSync(path.join(root, 'logo.svg'));
const faviconSvg = readFileSync(path.join(root, 'public/favicon.svg'));
const pub = path.join(root, 'public');

await sharp(faviconSvg).resize(32, 32).png().toFile(path.join(pub, 'favicon-32.png'));

await sharp(logoSvg)
  .resize(180, 180)
  .flatten({ background: '#0a0d14' })
  .png()
  .toFile(path.join(pub, 'apple-touch-icon.png'));

await sharp(logoSvg).resize(192, 192).png().toFile(path.join(pub, 'icon-192.png'));
await sharp(logoSvg).resize(512, 512).png().toFile(path.join(pub, 'icon-512.png'));

// Maskable icon with 80% safe zone on #0a0d14 background
const inner = await sharp(logoSvg).resize(410, 410).png().toBuffer();
await sharp({
  create: {
    width: 512,
    height: 512,
    channels: 4,
    background: '#0a0d14',
  },
})
  .composite([{ input: inner, left: 51, top: 51 }])
  .png()
  .toFile(path.join(pub, 'maskable-512.png'));

console.log('Generated PNG icons in public/');
