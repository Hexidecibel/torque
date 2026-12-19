// Renders the OG card and PNG icons into src/client/public with headless Chromium.
// Run via bin/make-images. Output files are committed; this only needs re-running when the art changes.
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../../..')
const pub = join(root, 'src/client/public')
const font = readFileSync(join(root, 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')).toString('base64')

const mark = (size: number, stroke = 2.2) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 32 32"><path d="M16 6.5l8.23 4.75v9.5L16 25.5l-8.23-4.75v-9.5z" fill="none" stroke="#2dd4bf" stroke-width="${stroke}" stroke-linejoin="round"/><circle cx="16" cy="16" r="3.4" fill="#2dd4bf"/></svg>`

const base = `<style>
@font-face { font-family: Inter; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Inter, sans-serif; font-feature-settings: 'tnum' 1, 'cv11' 1; -webkit-font-smoothing: antialiased; }
</style>`

const og = `<!doctype html><html><head>${base}<style>
body { width: 1200px; height: 630px; background: #0b0d10; color: #e8ecef; position: relative; overflow: hidden; }
.glow { position: absolute; inset: -200px auto auto -160px; width: 760px; height: 760px; border-radius: 50%; background: radial-gradient(circle, rgba(45,212,191,.13), transparent 62%); }
.grid { position: absolute; inset: 0; background-image: linear-gradient(rgba(255,255,255,.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.025) 1px, transparent 1px); background-size: 40px 40px; }
.left { position: absolute; left: 72px; top: 76px; width: 520px; }
.brand { display: flex; align-items: center; gap: 14px; }
.logo { width: 52px; height: 52px; border-radius: 13px; background: #0f1416; border: 1px solid #2a3238; display: grid; place-items: center; }
.word { font-size: 30px; font-weight: 650; letter-spacing: -0.02em; }
h1 { font-size: 50px; line-height: 1.08; letter-spacing: -0.035em; font-weight: 680; margin-top: 54px; }
h1 em { font-style: normal; color: #5eead4; }
p { color: #9aa4ad; font-size: 21px; line-height: 1.45; margin-top: 22px; }
.url { position: absolute; left: 72px; bottom: 60px; color: #7d8790; font-size: 18px; letter-spacing: .01em; }
.panel { position: absolute; right: 64px; top: 70px; width: 470px; background: #11151a; border: 1px solid #232a31; border-radius: 16px; box-shadow: 0 30px 80px rgba(0,0,0,.5); overflow: hidden; }
.ph { display: flex; justify-content: space-between; align-items: center; padding: 16px 20px; border-bottom: 1px solid #1d2329; }
.ph b { font-size: 16px; font-weight: 620; }
.pill { font-size: 12.5px; font-weight: 600; padding: 4px 10px; border-radius: 999px; }
.amber { background: rgba(245,158,11,.12); color: #fbbf24; border: 1px solid rgba(245,158,11,.3); }
.trace { padding: 14px 20px 6px; }
.t { display: flex; align-items: center; gap: 10px; font-size: 14px; color: #b4bdc5; padding: 6px 0; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: #2dd4bf; flex: none; }
.t span { color: #6f7a84; margin-left: auto; font-size: 13px; }
.diff { margin: 8px 20px; border: 1px solid #1d2329; border-radius: 10px; }
.d { display: flex; gap: 10px; font-size: 14px; padding: 9px 12px; border-top: 1px solid #1a1f25; color: #d5dbe0; }
.d:first-child { border-top: 0; }
.d i { font-style: normal; color: #34d399; font-weight: 700; width: 12px; }
.d s { text-decoration: none; margin-left: auto; color: #8b96a0; }
.flag { margin: 6px 20px 0; font-size: 13px; color: #fca5a5; background: rgba(239,68,68,.08); border: 1px solid rgba(239,68,68,.25); padding: 8px 12px; border-radius: 9px; }
.foot { display: flex; justify-content: space-between; align-items: center; padding: 16px 20px 18px; }
.foot small { color: #7d8790; font-size: 13px; }
.btn { background: #2dd4bf; color: #04201c; font-weight: 650; font-size: 14.5px; padding: 9px 16px; border-radius: 9px; }
</style></head><body><div class="grid"></div><div class="glow"></div>
<div class="left">
  <div class="brand"><div class="logo">${mark(34)}</div><div class="word">Torque</div></div>
  <h1>An AI agent for fleet maintenance that <em>can't change anything</em> on its own.</h1>
  <p>It reads the records and drafts a repair plan. Code checks it. A person applies it.</p>
</div>
<div class="url">fleet.ccushman.com</div>
<div class="panel">
  <div class="ph"><b>Plan · BUS-14 front brakes</b><div class="pill amber">Waiting for approval</div></div>
  <div class="trace">
    <div class="t"><div class="dot"></div>Read asset BUS-14<span>2019 Blue Bird Vision</span></div>
    <div class="t"><div class="dot"></div>Checked inspections<span>brake 90-day overdue</span></div>
    <div class="t"><div class="dot"></div>Searched parts<span>2 matches</span></div>
    <div class="t"><div class="dot"></div>Flat-rate labor guide<span>5 tasks</span></div>
  </div>
  <div class="diff">
    <div class="d"><i>+</i>Work order · VMRS 013 · safety<s>new</s></div>
    <div class="d"><i>+</i>Front brake pads and hardware<s>2.0 h</s></div>
    <div class="d"><i>+</i>Reserve BP-4410 × 1<s>$186</s></div>
    <div class="d"><i>+</i>PO for RT-2210 rotors × 2<s>$836</s></div>
  </div>
  <div class="flag">Technician can't request purchase orders</div>
  <div class="foot"><small>Re-checked at Apply</small><div class="btn">Apply plan</div></div>
</div></body></html>`

const icon = (size: number) =>
  `<!doctype html><html><head>${base}<style>body{width:${size}px;height:${size}px;background:#0f1416;display:grid;place-items:center}</style></head><body>${mark(Math.round(size * 0.78), 2.2)}</body></html>`

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' })
try {
  const shot = async (html: string, w: number, h: number, file: string) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
    await page.setContent(html, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: join(pub, file), type: 'png' })
    await page.close()
    console.log('wrote', file)
  }
  await shot(og, 1200, 630, 'og.png')
  await shot(icon(32), 32, 32, 'favicon-32.png')
  await shot(icon(180), 180, 180, 'apple-touch-icon.png')
} finally {
  await browser.close()
}
