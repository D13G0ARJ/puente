// Genera todos los íconos de Puente desde un único SVG.
import sharp from 'sharp';
import fs from 'fs';
const root = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');

// Glifo: un puente en arco (tablero, arco y tirantes).
const glyph = (s = 1, color = '#fff') => `
  <g transform="translate(512 512) scale(${s}) translate(-512 -512)" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">
    <path d="M166 392 H858" stroke-width="68"/>
    <path d="M236 742 C318 452 706 452 788 742" stroke-width="68"/>
    <path d="M374 392 V560 M512 392 V520 M650 392 V560" stroke-width="52"/>
    <path d="M236 392 V742 M788 392 V742" stroke-width="68"/>
  </g>`;
const bg = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5FE3B6"/><stop offset="1" stop-color="#22A37C"/></linearGradient></defs>`;
const full = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg}<rect width="1024" height="1024" rx="232" fill="url(#g)"/>${glyph(0.92, '#08201a')}</svg>`;
const square = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg}<rect width="1024" height="1024" fill="url(#g)"/>${glyph(0.92, '#08201a')}</svg>`;
const fg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${glyph(0.58, '#08201a')}</svg>`;
const bgOnly = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg}<rect width="1024" height="1024" fill="url(#g)"/></svg>`;
const tray = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${bg}<rect x="40" y="40" width="944" height="944" rx="240" fill="url(#g)"/>${glyph(1.02, '#08201a')}</svg>`;
// Ícono de notificación de Android: blanco sobre transparente.
const notif = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${glyph(1.05, '#fff')}</svg>`;

const png = (svg, size, out) => { fs.mkdirSync(out.replace(/[\/][^\/]+$/, ''), { recursive: true }); return sharp(Buffer.from(svg)).resize(size, size).png().toFile(out); };

await png(full, 512, `${root}pc/assets/icon.png`);
await png(tray, 32, `${root}pc/assets/tray.png`);
await png(tray, 64, `${root}pc/assets/tray@2x.png`);
await png(square, 1024, `${root}movil/assets/icon-only.png`);
await png(fg, 1024, `${root}movil/assets/icon-foreground.png`);
await png(bgOnly, 1024, `${root}movil/assets/icon-background.png`);
await png(full, 1024, `${root}movil/public/icon.png`);
for (const [d, s] of [['mdpi', 24], ['hdpi', 36], ['xhdpi', 48], ['xxhdpi', 72], ['xxxhdpi', 96]]) {
  await png(notif, s, `${root}movil/notif/drawable-${d}/ic_stat_puente.png`);
}
fs.mkdirSync(`${root}movil/public`, { recursive: true });
fs.writeFileSync(`${root}movil/public/icon.svg`, full);
console.log('ok');
