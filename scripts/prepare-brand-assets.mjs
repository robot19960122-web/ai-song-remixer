// Deterministic brand resources, generated from the site's existing logo.
import sharp from 'sharp';
import {readFile, writeFile} from 'node:fs/promises';
const icon = await readFile(new URL('../public/favicon.svg', import.meta.url));
for (const [path, size] of [['apple-touch-icon.png',180],['brand/icon-192.png',192],['brand/icon-512.png',512]]) {
  await sharp(icon).resize(size,size).png().toFile(new URL(`../public/${path}`,import.meta.url).pathname);
}
const bars = Array.from({length:58}, (_,i) => {
  const h = 18 + Math.round((Math.sin(i*1.7)**2)*65 + (Math.sin(i*.28)**2)*80);
  return `<rect x="${72+i*18}" y="${475-h/2}" width="8" height="${h}" rx="4" fill="${i<29?'#50dbc4':'#acc6ff'}"/>`;
}).join('');
const card = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#101b28"/><path fill="#50dbc4" d="M90 55h72l-21 21H69zm0 35h55l-21 21H69z"/><g font-family="Arial, sans-serif" fill="#f0f6ff"><text x="70" y="210" font-size="76" font-weight="700">AI Song Remixer</text><text x="74" y="285" font-size="34">Nightcore. Slowed + Reverb. Your next version.</text><text x="74" y="343" font-size="28" fill="#a7dcd4">Free MP3 downloads · No sign-in required</text></g>${bars}<text x="74" y="584" font-family="Arial, sans-serif" font-size="24" fill="#b6c8db">ai-song-remixer.com</text></svg>`;
await writeFile(new URL('../public/brand/share-card.svg',import.meta.url),card);
await sharp(Buffer.from(card)).png().toFile(new URL('../public/brand/share-card.png',import.meta.url).pathname);
