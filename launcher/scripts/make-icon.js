// Renders the Ember app icon to build/icon.png (512x512). Run: npx electron scripts/make-icon.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs>
 <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a1410"/><stop offset="1" stop-color="#0c0708"/></linearGradient>
 <radialGradient id="glow" cx=".5" cy=".72" r=".55"><stop offset="0" stop-color="#ff7a2e" stop-opacity=".75"/><stop offset="1" stop-color="#ff7a2e" stop-opacity="0"/></radialGradient>
 <linearGradient id="fl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff4a1c"/><stop offset=".55" stop-color="#ff8a2e"/><stop offset="1" stop-color="#ffd36b"/></linearGradient>
 <linearGradient id="core" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd36b"/><stop offset="1" stop-color="#fff4d6"/></linearGradient>
 <filter id="b" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="10"/></filter>
</defs>
<rect x="16" y="16" width="480" height="480" rx="112" fill="url(#bg)"/>
<rect x="16" y="16" width="480" height="480" rx="112" fill="url(#glow)"/>
<rect x="18" y="18" width="476" height="476" rx="110" fill="none" stroke="#ffffff" stroke-opacity=".08" stroke-width="4"/>
<g transform="translate(256 270) scale(13) translate(-12 -12)">
 <path filter="url(#b)" opacity=".6" fill="#ff6a20" d="M12 2c1 3.5-1.6 5.4-1.6 8.1 0 1.2.8 2.1 1.9 2.1 1.6 0 2.3-1.6 1.9-3.8 2.6 1.8 4.3 4.6 4.3 7.4A6.5 6.5 0 0 1 12 22a6.5 6.5 0 0 1-6.5-6.2C5.5 10.6 10.8 8.4 12 2Z"/>
 <path fill="url(#fl)" d="M12 2c1 3.5-1.6 5.4-1.6 8.1 0 1.2.8 2.1 1.9 2.1 1.6 0 2.3-1.6 1.9-3.8 2.6 1.8 4.3 4.6 4.3 7.4A6.5 6.5 0 0 1 12 22a6.5 6.5 0 0 1-6.5-6.2C5.5 10.6 10.8 8.4 12 2Z"/>
 <path fill="url(#core)" opacity=".9" d="M12 12.6c.5 1.7-.7 2.4-.7 3.6 0 .6.4 1 .9 1 .8 0 1.1-.8.9-1.8 1.2.8 1.9 2 1.9 3.2A3 3 0 0 1 12 21.4a3 3 0 0 1-3-2.8c0-2.4 2.4-3.4 3-6Z"/>
</g>
<circle cx="150" cy="150" r="6" fill="#ffd36b" opacity=".8"/><circle cx="372" cy="120" r="4" fill="#ffb35e" opacity=".7"/><circle cx="392" cy="214" r="5" fill="#ff8a2e" opacity=".6"/>
</svg>`;
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, backgroundColor: '#00000000', webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,' + encodeURIComponent(`<body style="margin:0;background:transparent">${svg}</body>`));
  await new Promise((r) => setTimeout(r, 500));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.png'), img.resize({ width: 512, height: 512 }).toPNG());
  fs.writeFileSync(path.join(__dirname, '..', 'renderer', 'icon.png'), img.resize({ width: 128, height: 128 }).toPNG());
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.svg'), svg);
  // Multi-size .ico (PNG-compressed entries) for the exe, installer and shortcuts.
  const sizes = [256, 128, 64, 48, 32, 24, 16];
  const pngs = sizes.map((sz) => img.resize({ width: sz, height: sz, quality: 'best' }).toPNG());
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((sz, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(sz >= 256 ? 0 : sz, e); header.writeUInt8(sz >= 256 ? 0 : sz, e + 1);
    header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(pngs[i].length, e + 8); header.writeUInt32LE(offset, e + 12);
    offset += pngs[i].length;
  });
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.ico'), Buffer.concat([header, ...pngs]));
  console.log('corner alpha', img.toBitmap()[3]);
  app.quit();
});
