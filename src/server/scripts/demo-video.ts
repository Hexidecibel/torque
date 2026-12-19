// Record the README demo: the Bus 14 run on a phone, end to end, then the plow
// pump PO going to review. Recorded runs only, on a private instance with scratch
// data, so the model is never called (the API key it gets is a dummy).
//
// Writes:
//   src/client/public/demo.mp4  served by the app at /demo.mp4
//   assets/demo.gif             the README loop
//   assets/demo-poster.png      a still of the plan
import { chromium, type Page } from 'playwright-core'
import { spawn, execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../../..')
const work = join(root, 'state/demo-video')
const data = join(work, 'data')
const state = join(work, 'state')
const PORT = Number(process.env.DEMO_PORT || 9451)
const BASE = `http://127.0.0.1:${PORT}`
const W = 390
const H = 844

function prepData() {
  rmSync(work, { recursive: true, force: true })
  mkdirSync(join(data, 'replays'), { recursive: true })
  mkdirSync(state, { recursive: true })
  cpSync(join(root, 'data/seed.json'), join(data, 'seed.json'))
  cpSync(join(root, 'data/evals'), join(data, 'evals'), { recursive: true })
  for (const f of readdirSync(join(root, 'data/replays'))) cpSync(join(root, 'data/replays', f), join(data, 'replays', f))
}

async function startServer() {
  const child = spawn(process.execPath, [join(root, 'node_modules/tsx/dist/cli.mjs'), join(root, 'src/server/index.ts')], {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(PORT),
      STATIC_ROOT: join(root, 'dist/public'),
      DATA_DIR: data,
      TORQUE_STATE_DIR: state,
      TORQUE_DAILY_CAP_USD: '0',
      ANTHROPIC_API_KEY: 'dummy-demo-never-called',
    },
    stdio: 'ignore',
  })
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return child
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  child.kill()
  throw new Error('demo server did not start')
}

// A touch ripple, so taps read on video. A string: tsx would wrap a named function.
const TAPS = `addEventListener('pointerdown', (e) => {
  const d = document.createElement('div')
  d.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(255,255,255,.35);border:2px solid rgba(255,255,255,.8);transition:transform .45s ease-out,opacity .45s ease-out;left:' + e.clientX + 'px;top:' + e.clientY + 'px'
  document.body.appendChild(d)
  requestAnimationFrame(() => { d.style.transform = 'scale(1.8)'; d.style.opacity = '0' })
  setTimeout(() => d.remove(), 600)
}, true)`

const pause = (page: Page, ms: number) => page.waitForTimeout(ms)
async function tap(page: Page, sel: string, text?: string) {
  const el = text ? page.locator(sel, { hasText: text }).first() : page.locator(sel).first()
  await el.scrollIntoViewIfNeeded()
  await el.tap()
}
async function waitDone(page: Page) {
  await page.waitForFunction(() => ![...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Stop'), null, {
    timeout: 90_000,
  })
}
async function approve(page: Page) {
  if (await page.locator('button.review:visible').count()) {
    await tap(page, 'button.review')
    await pause(page, 1600)
    await page.locator('.ack input').scrollIntoViewIfNeeded()
    await page.locator('.ack input').tap()
    await pause(page, 900)
  }
  await tap(page, 'button.apply')
}

prepData()
const server = await startServer()
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' })
let raw: string | undefined
let lead: number | undefined
try {
  const c = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    // Frames come at CSS-pixel size whatever is asked for; the encode below scales them 2x.
    recordVideo: { dir: work, size: { width: W, height: H } },
  })
  await c.addInitScript(TAPS)
  const t0 = Date.now()
  const page = await c.newPage()
  await page.goto(BASE)
  await page.waitForSelector('.welcome .sheet')
  await pause(page, 600)
  lead = (Date.now() - t0) / 1000 - 0.4

  // Welcome, then straight to the request screen.
  await pause(page, 1800)
  await tap(page, '.welcome button', 'Explore')
  await pause(page, 1500)

  // Bus 14: tap the card, watch it dig, get the plan.
  await tap(page, 'button.prob', 'Bus 14')
  await waitDone(page)
  await page.waitForSelector('[data-tour=plan]')
  await pause(page, 1200)
  await page.locator('[data-tour=flags]').scrollIntoViewIfNeeded()
  await pause(page, 2200)
  await page.screenshot({ path: join(root, 'assets/demo-poster.png') })
  await approve(page)
  await page.waitForSelector('[data-tour=payoff]')
  await pause(page, 3500)

  // Plow 07: the $6,240 pump PO goes to a second manager.
  await tap(page, '.newreq')
  await pause(page, 1000)
  await tap(page, 'button.prob', 'Plow 07')
  await waitDone(page)
  await page.waitForSelector('[data-tour=plan]')
  await pause(page, 2500)
  await approve(page)
  await page.waitForSelector('[data-tour=payoff]')
  await pause(page, 2500)
  await tap(page, '.tabs a', 'Fleet')
  await pause(page, 800)
  await tap(page, '.fstrip a', 'Review')
  await pause(page, 3000)

  raw = await page.video()!.path()
  await c.close()
} finally {
  await browser.close()
  server.kill()
}

if (!raw || lead === undefined) throw new Error('no video recorded')

// A plain dark bezel stands in for a device frame.
const frame = 'scale=iw*2:ih*2:flags=lanczos,pad=iw+48:ih+48:24:24:color=0x050506,pad=iw+8:ih+8:4:4:color=0x30343b'
const mp4 = join(root, 'src/client/public/demo.mp4')
const gif = join(root, 'assets/demo.gif')
const ff = (args: string[]) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' })
ff([
  '-ss',
  lead.toFixed(2),
  '-i',
  raw,
  '-vf',
  `fps=30,${frame}`,
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  '-crf',
  '28',
  '-preset',
  'slow',
  '-movflags',
  '+faststart',
  '-an',
  mp4,
])
ff([
  '-i',
  mp4,
  '-vf',
  'fps=10,scale=320:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
  gif,
])
const mb = (f: string) => (statSync(f).size / 1e6).toFixed(1)
console.log(`demo.mp4 ${mb(mp4)} MB, demo.gif ${mb(gif)} MB, poster assets/demo-poster.png`)
if (statSync(gif).size > 5e6) process.exitCode = 1
