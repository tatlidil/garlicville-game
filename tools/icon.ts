// Renders the app icon and splash from the same SVG art the game uses (no dev server needed).
//   tools/out/icon-1024.png      1024×1024 opaque (App Store / AppIcon; no alpha channel)
//   tools/out/splash-2732.png    2732×2732 opaque (LaunchScreen image)
//   public/apple-touch-icon.png  180×180, public/favicon.png 64×64
// node tools/icon.ts

import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { garlicPath, roleArt } from '../src/art/art.ts';

mkdirSync('tools/out', { recursive: true });

const inner = (svg: string) => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

function iconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <radialGradient id="bg" cx="50%" cy="30%" r="80%"><stop offset="0" stop-color="#4b3590"/><stop offset=".55" stop-color="#2b1d4f"/><stop offset="1" stop-color="#120b26"/></radialGradient>
    <radialGradient id="moon" cx="50%" cy="50%" r="50%"><stop offset=".72" stop-color="#fff4c2"/><stop offset="1" stop-color="#fff4c2" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <circle cx="760" cy="250" r="230" fill="url(#moon)" opacity=".9"/>
  <circle cx="760" cy="250" r="165" fill="#fff4c2"/>
  <circle cx="710" cy="210" r="22" fill="#f3e3a0"/><circle cx="800" cy="300" r="30" fill="#f3e3a0"/>
  <g transform="translate(92 150) scale(8.2)">${inner(roleArt('vampire'))}</g>
  <g transform="translate(790 790) scale(13) rotate(-14)">${garlicPath(0, 0, 1)}</g>
</svg>`;
}

function splashSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732">
  <rect width="2732" height="2732" fill="#1d1338"/>
  <g transform="translate(1116 1066) scale(5)">${inner(roleArt('vampire'))}</g>
</svg>`;
}

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
async function render(svg: string, size: number, path: string) {
  const page = await browser.newPage();
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  // App Store icons must not have an alpha channel: shoot as JPEG (no alpha), convert to PNG with sips.
  const jpg = path.replace(/\.png$/, '.jpg');
  await page.screenshot({ path: jpg, type: 'jpeg', quality: 100, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  execFileSync('sips', ['-s', 'format', 'png', jpg, '--out', path], { stdio: 'ignore' });
}
await render(iconSvg(), 1024, 'tools/out/icon-1024.png');
await render(splashSvg(), 2732, 'tools/out/splash-2732.png');
await browser.close();
execFileSync('sips', ['-z', '180', '180', 'tools/out/icon-1024.png', '--out', 'public/apple-touch-icon.png'], { stdio: 'ignore' });
execFileSync('sips', ['-z', '64', '64', 'tools/out/icon-1024.png', '--out', 'public/favicon.png'], { stdio: 'ignore' });
console.log('icon + splash written');
