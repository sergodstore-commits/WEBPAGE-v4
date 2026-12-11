import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
const logo = await readFile('public/brand/sergod-logo.webp');
await sharp(logo)
  .resize({ width: 480, withoutEnlargement: true })
  .webp({ quality: 95, effort: 6, smartSubsample: true })
  .toFile('public/brand/sergod-logo-480.webp');
console.log('Logo optimizado; original conservado.');
