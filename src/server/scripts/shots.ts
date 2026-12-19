// Screenshot every UI state at desktop (1440) and phone (390) widths.
//
// Runs a private server instance on SHOTS_PORT with a scratch DATA_DIR and
// state dir under shots/, never the production state. Two recordings in the
// scratch copy are altered on purpose so the invalid-plan and error states can
// be captured without spending anything: patrol09 ends in a plan that fails
// the real schema, ref03 ends in an API error. No model is ever called: the
// API key given to the instance is a dummy, and invited contexts never press Run.
import { chromium, type Browser, type Page } from 'playwright-core'
import { spawn, execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PlanSchema } from '../../shared/schemas'
import { PRESETS } from '../../shared/presets'

// Recordings are edited as plain JSON here, on purpose: the point is to break them.
type Frame = { t: number; e: { type: string; plan?: unknown } }
type BrokenPlan = { laborLines: { hours: unknown }[]; workOrder: { priority?: unknown } }

const root = join(import.meta.dirname, '../../..')
const out = join(root, 'shots')
const data = join(out, 'data')
const state = join(out, 'state')
const PORT = Number(process.env.SHOTS_PORT || 3001)
const BASE = `http://127.0.0.1:${PORT}`
const node = process.execPath
const tsx = join(root, 'node_modules/tsx/dist/cli.mjs')
const prompt = (id: string) => PRESETS.find((p) => p.id === id)!.prompt
const consoleProblems: string[] = []
const layoutProblems: string[] = []

function prepData() {
  rmSync(out, { recursive: true, force: true })
  mkdirSync(join(data, 'replays'), { recursive: true })
  mkdirSync(state, { recursive: true })
  cpSync(join(root, 'data/seed.json'), join(data, 'seed.json'))
  cpSync(join(root, 'data/evals'), join(data, 'evals'), { recursive: true })
  for (const f of readdirSync(join(root, 'data/replays'))) cpSync(join(root, 'data/replays', f), join(data, 'replays', f))

  // patrol09: keep the reads, then a plan with a real schema failure.
  const p9 = JSON.parse(readFileSync(join(data, 'replays/patrol09-trans.json'), 'utf8'))
  const planEv = (p9.events as Frame[]).find((x) => x.e.type === 'plan')!
  const broken = structuredClone(planEv.e.plan) as BrokenPlan
  broken.laborLines[0].hours = 'about 4'
  delete broken.workOrder.priority
  const parsed = PlanSchema.safeParse(broken)
  const issues = parsed.success
    ? ['(plan): unexpected pass']
    : parsed.error.issues.map((i) => `${i.path.join('.') || '(plan)'}: ${i.message}`)
  const keep = (p9.events as Frame[]).filter((x) => !['plan', 'done', 'text'].includes(x.e.type))
  const t = keep.at(-1)!.t
  p9.events = [
    ...keep,
    { t: t + 200, e: { type: 'plan_invalid', issues, raw: broken } },
    { t: t + 220, e: { type: 'done', costUsd: p9.costUsd, turns: 3, ms: t + 220, outcome: 'plan_invalid' } },
  ]
  writeFileSync(join(data, 'replays/patrol09-trans.json'), JSON.stringify(p9))

  // ref03: two reads, then the API fails.
  const r3 = JSON.parse(readFileSync(join(data, 'replays/ref03-packer.json'), 'utf8'))
  const firstResults = (r3.events as Frame[]).filter((x) => x.e.type !== 'plan' && x.e.type !== 'done').slice(0, 4)
  const t3 = firstResults.at(-1)!.t
  r3.events = [
    ...firstResults,
    { t: t3 + 400, e: { type: 'error', message: 'The model service is busy right now. Nothing was changed. Try again in a minute.' } },
    { t: t3 + 410, e: { type: 'done', costUsd: 0.004, turns: 1, ms: t3 + 410, outcome: 'error' } },
  ]
  writeFileSync(join(data, 'replays/ref03-packer.json'), JSON.stringify(r3))
}

function mintInvite(): string {
  const outp = execFileSync(node, [tsx, join(root, 'src/server/scripts/invite.ts'), 'shots', '--cap', '5'], {
    env: { ...process.env, TORQUE_STATE_DIR: state, TORQUE_PUBLIC_URL: BASE },
    encoding: 'utf8',
  })
  return outp.match(/\?k=([A-Za-z0-9_-]+)/)![1]
}

async function startServer(cap: string) {
  const child = spawn(node, [tsx, join(root, 'src/server/index.ts')], {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(PORT),
      STATIC_ROOT: join(root, 'dist/public'),
      DATA_DIR: data,
      TORQUE_STATE_DIR: state,
      TORQUE_DAILY_CAP_USD: cap,
      ANTHROPIC_API_KEY: 'dummy-shots-never-called',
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
  throw new Error('shots server did not start')
}

type Size = { name: string; width: number; height: number; mobile: boolean }
const DESK: Size = { name: 'desktop', width: 1440, height: 900, mobile: false }
const PHONE: Size = { name: 'phone', width: 390, height: 844, mobile: true }
const SMALL: Size = { name: 'phone360', width: 360, height: 780, mobile: true }
const BIG: Size = { name: 'phone430', width: 430, height: 932, mobile: true }
const PHONES = [PHONE, SMALL, BIG]
const LAPTOP: Size = { name: 'laptop', width: 1280, height: 720, mobile: false }
const TABLET: Size = { name: 'tablet', width: 1024, height: 768, mobile: false }

async function ctx(browser: Browser, size: Size, invite?: string, opts: { tour?: boolean; quiet?: boolean; blockTiles?: boolean } = {}) {
  const c = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: 2,
    isMobile: size.mobile,
    hasTouch: size.mobile,
    reducedMotion: 'reduce',
  })
  // A first visit opens the welcome sheet; every context but the tour one has "seen" it.
  if (!opts.tour) await c.addInitScript(() => localStorage.setItem('torque.tour.v1', '1'))
  if (opts.blockTiles) await c.route('https://tiles.openfreemap.org/**', (r) => r.abort())
  const page = await c.newPage()
  if (!opts.quiet) {
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') consoleProblems.push(`[${size.name}] ${m.text()}`)
    })
    page.on('pageerror', (e) => consoleProblems.push(`[${size.name}] pageerror ${e.message}`))
  }
  if (invite) await page.goto(`${BASE}/?k=${invite}`)
  else await page.goto(BASE)
  await page.waitForSelector('textarea')
  return { c, page }
}

const shot = async (page: Page, name: string, size: Size, full = false) => {
  // Full-page captures of a scrolled page draw the fixed shell at the scroll
  // offset, so go back to the top first.
  if (full) await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(250)
  await checkFit(page, `${name}-${size.name}`)
  for (const p of await affordanceProblems(page)) affordance.add(p)
  if (size.mobile) for (const p of await touchProblems(page)) touch.add(`${p} [${size.name}]`)
  await page.screenshot({ path: join(out, `${name}-${size.name}.png`), fullPage: full && !size.mobile })
  console.log('shot', `${name}-${size.name}.png`)
}

// Affordance: everything you can click shows a pointer, and nothing else does.
// Problems are keyed by element, not by shot, so one bad style reports once.
const affordance = new Set<string>()
async function affordanceProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // No named helpers in here: tsx wraps them in __name(), which the page lacks.
    const ACT = 'button:not(:disabled), a[href], [role=button], [role=tab], select:not(:disabled), [tabindex="0"]'
    const out: string[] = []
    for (const el of document.querySelectorAll('body *')) {
      if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue
      const c = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
      const name = el.tagName.toLowerCase() + c
      const ptr = getComputedStyle(el).cursor === 'pointer'
      if (el.matches(ACT)) {
        if (!ptr && !el.closest('.maplibregl-ctrl, .maplibregl-canvas, [inert]')) out.push(`clickable without pointer: ${name}`)
      } else if (ptr && !(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer')) {
        if (!el.closest(ACT + ', label, summary, .maplibregl-canvas-container')) out.push(`pointer on non-interactive: ${name}`)
      }
    }
    return out
  })
}

// Phones: every tap target is at least 44x44, and the screen's primary action sits
// in the bottom half, under the thumb. Keyed by element, like affordance.
const touch = new Set<string>()
async function touchProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const ACT = 'button:not(:disabled), a[href], [role=button], [role=tab], select:not(:disabled), input, textarea, [tabindex="0"]'
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>(ACT)) {
      if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue
      // Map attribution is legal small print, not a control.
      if (el.closest('.maplibregl-canvas, .maplibregl-ctrl-attrib-inner, [inert], .inl, .tour .catch')) continue
      // A checkbox's target is its label.
      const r = (el.matches('input') && el.closest('label') ? el.closest('label')! : el).getBoundingClientRect()
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue
      const c = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
      const name = el.tagName.toLowerCase() + c + (el.textContent?.trim() ? ` "${el.textContent.trim().slice(0, 20)}"` : '')
      if (r.width < 43 || r.height < 43) out.push(`tap target ${Math.round(r.width)}x${Math.round(r.height)}: ${name}`)
    }
    for (const el of document.querySelectorAll<HTMLElement>('.btn.primary')) {
      if (!el.getClientRects().length || el.closest('.tour, .toasts, .about')) continue
      const r = el.getBoundingClientRect()
      if (r.bottom < 0 || r.top > innerHeight) continue
      if (r.top < innerHeight / 2)
        out.push(`primary in the top half (${Math.round(r.top)}px): button "${el.textContent?.trim().slice(0, 20)}"`)
    }
    return out
  })
}

// On a phone the shell owns the screen: the document must never scroll, and
// nothing may stick out sideways.
async function checkFit(page: Page, label: string) {
  const r = await page.evaluate(() => {
    const d = document.scrollingElement!
    return { h: d.scrollHeight, w: d.scrollWidth, ih: innerHeight, iw: innerWidth }
  })
  if (r.h > r.ih + 1 || r.w > r.iw + 1) layoutProblems.push(`${label}: page ${r.w}x${r.h} > viewport ${r.iw}x${r.ih}`)
  for (const p of await tableProblems(page)) layoutProblems.push(`${label}: ${p}`)
}

// Table rules: only the table box scrolls (never main on a list screen), no
// sideways overflow, and a short table still reaches the bottom of its area.
async function tableProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []
    const main = document.querySelector('main')!
    if (main.querySelector(':scope > .view') && main.scrollHeight > main.clientHeight + 1)
      out.push(`main scrolls (${main.scrollHeight} > ${main.clientHeight})`)
    for (const b of document.querySelectorAll<HTMLElement>('.tbox')) {
      const r = b.getBoundingClientRect()
      if (!r.height) continue
      if (b.scrollWidth > b.clientWidth + 1) out.push(`table sideways ${b.scrollWidth} > ${b.clientWidth}`)
      if (b.scrollLeft) out.push('table scrolled sideways')
      // The gap below the box: to the next visible block in its column, else to the bottom of its area.
      const block = (b.closest('.tpanel') as HTMLElement | null) ?? b
      let next = block.nextElementSibling as HTMLElement | null
      while (next && !next.getBoundingClientRect().height) next = next.nextElementSibling as HTMLElement | null
      const host = b.closest('.dframe, .console > .main, .view') as HTMLElement | null
      const limit = next ? next.getBoundingClientRect().top : (host?.getBoundingClientRect().bottom ?? innerHeight)
      if (limit - r.bottom > 16) out.push(`table box ends ${Math.round(limit - r.bottom)}px above its area`)
    }
    return out
  })
}

// Long table (Parts): scroll the table box; the header must stay put and the page must not move.
async function checkStickyScroll(page: Page, label: string) {
  const r = await page.evaluate(async () => {
    const b = document.querySelector<HTMLElement>('.tbox')!
    // Phone list tables have no visible header; then only the scroll itself is checked.
    const th = Array.from(b.querySelectorAll('thead th')).find((e) => e.getClientRects().length)
    const before = th?.getBoundingClientRect().top ?? 0
    b.scrollTop = 400
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
    return {
      scrolled: b.scrollTop,
      drift: th ? Math.abs(th.getBoundingClientRect().top - before) : 0,
      page: document.scrollingElement!.scrollTop,
      main: document.querySelector('main')!.scrollTop,
    }
  })
  if (!r.scrolled) layoutProblems.push(`${label}: table box did not scroll`)
  if (r.drift > 1) layoutProblems.push(`${label}: header moved ${r.drift}px while scrolling`)
  if (r.page || r.main) layoutProblems.push(`${label}: page/main scrolled`)
}

// "New request" under the steps (desktop) or in the bottom bar (phone).
// Phone with a pending plan: the bar offers Discard first, then New request.
const newRequest = async (page: Page) => {
  const btn = page.locator('.newreq:visible').first()
  if (!(await btn.count())) {
    await page.locator('.abar button:visible', { hasText: 'Discard' }).click()
    await page.waitForTimeout(300)
  }
  await btn.click()
}

// A plan with open questions shows "Review N checks" in Apply's slot until
// "I've checked these" is ticked.
async function apply(page: Page) {
  const review = page.locator('button.review:visible')
  if (await review.count()) {
    await review.click()
    await page.locator('.ack input').check()
  }
  await page.locator('button.apply').click()
}

async function runPreset(page: Page, id: string) {
  await page.locator('textarea').fill(prompt(id))
  await page.getByRole('button', { name: 'Run', exact: true }).click()
}
async function waitDone(page: Page) {
  await page.waitForFunction(() => ![...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Stop'), null, {
    timeout: 90_000,
  })
  await page.waitForTimeout(400)
}
const go = async (page: Page, path: string) => {
  await page.evaluate((p) => {
    history.pushState({}, '', p)
    dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(500)
}

async function phaseNormal(browser: Browser, invite: string) {
  for (const size of [DESK, ...PHONES]) {
    // Visitor without an invite: replay banner, first screen.
    let { c, page } = await ctx(browser, size)
    await shot(page, '01-first-screen-replay', size)
    // Streaming, then the finished plan.
    await runPreset(page, 'bus14-brakes')
    await page.waitForTimeout(2500)
    await shot(page, '02-streaming', size)
    await waitDone(page)
    await shot(page, '03-plan-ready', size, true)
    if (size.mobile) {
      // The open questions sit below the fold on a phone: Review scrolls to them.
      await page.locator('button.review').click()
      await page.waitForTimeout(500)
      await shot(page, '03b-plan-questions', size)
      await page.evaluate(() => window.scrollTo(0, 0))
      for (const el of await page.locator('.dframe, .console > .main, .view').all()) await el.evaluate((e) => e.scrollTo(0, 0))
    }
    // Blocked apply: switch to Technician after the plan came back.
    await page.selectOption('select.role-select', 'technician')
    await page.waitForTimeout(400)
    await apply(page)
    await page.waitForTimeout(900)
    await shot(page, '04-apply-blocked', size, true)
    await page.selectOption('select.role-select', 'fleet_manager')
    await page.waitForTimeout(400)
    await apply(page)
    await page.waitForTimeout(900)
    await shot(page, '05-applied', size, true)
    // Plow pump: PO over threshold -> review queue.
    await newRequest(page)
    await runPreset(page, 'plow07-pump')
    await waitDone(page)
    await apply(page)
    await page.waitForTimeout(900)
    await go(page, '/review')
    await shot(page, '06-review-queue', size, true)
    await go(page, '/work-orders')
    await shot(page, '07-work-orders', size, true)
    await go(page, '/parts')
    await shot(page, '08-parts', size, true)
    await go(page, '/map')
    await page.waitForSelector('.mdot', { timeout: 20_000 })
    await page.waitForTimeout(2500)
    await shot(page, '17-map', size)
    // A status chip filters the markers on the map, and All brings them back.
    const shown = () =>
      page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.mdot')].filter((d) => d.style.display !== 'none').length)
    const all = await shown()
    await page.locator('.legend .lg', { hasText: 'Inspection overdue' }).click()
    await page.waitForTimeout(300)
    const only = await shown()
    if (!(only > 0 && only < all)) layoutProblems.push(`map-filter-${size.name}: chip left ${only} of ${all} markers`)
    await shot(page, '17b-map-filter', size)
    await page.locator('.legend .lg', { hasText: 'All' }).click()
    await page.waitForTimeout(300)
    if ((await shown()) !== all) layoutProblems.push(`map-filter-${size.name}: All did not restore the markers`)
    await page.locator('.mdot[aria-label="PLOW-07"]').dispatchEvent('click')
    await page.waitForTimeout(600)
    await shot(page, '18-map-panel', size)
    await go(page, '/evals')
    await shot(page, '09-evals', size, true)
    await go(page, '/about')
    await shot(page, '10-about', size, true)
    await go(page, '/')
    await newRequest(page).catch(() => {})
    await runPreset(page, 'patrol09-trans')
    await waitDone(page)
    await shot(page, '11-invalid-plan', size, true)
    await newRequest(page)
    await runPreset(page, 'ref03-packer')
    await waitDone(page)
    await shot(page, '12-run-error', size)
    await c.close()

    // Empty review queue on a fresh sandbox.
    ;({ c, page } = await ctx(browser, size))
    await go(page, '/review')
    await shot(page, '13-review-empty', size)
    await c.close()

    // Loading skeleton: hold /api/state.
    {
      const cc = await browser.newContext({
        viewport: { width: size.width, height: size.height },
        deviceScaleFactor: 2,
        isMobile: size.mobile,
        reducedMotion: 'reduce',
      })
      const p = await cc.newPage()
      await p.route('**/api/state', async (r) => {
        await new Promise((res) => setTimeout(res, 4000))
        await r.continue()
      })
      p.goto(BASE).catch(() => {})
      await p.waitForTimeout(1200)
      await shot(p, '14-loading', size)
      await cc.close()
    }

    // Invited visitor: live pill (never press Run here).
    ;({ c, page } = await ctx(browser, size, invite))
    await shot(page, '15-invited-live', size)
    await c.close()
  }
}

async function phaseMapFallback(browser: Browser) {
  for (const size of [DESK, PHONE]) {
    // Tiles blocked: the map gives up quietly; the asset list stays.
    const { c, page } = await ctx(browser, size, undefined, { quiet: true, blockTiles: true })
    await go(page, '/map')
    await page.waitForSelector('.mapbox.off', { timeout: 20_000 })
    await shot(page, '19-map-fallback', size)
    await c.close()
  }
}

// What each tour step is about. Every one of these must be on screen, inside its scroll
// box, and not under a sticky bar or the callout, or the step points at nothing.
const TOUR_KEYS: Record<string, string[]> = {
  Ask: ['[data-tour=composer] textarea'],
  Watch: ['[data-tour=trace] .panel-h', '[data-tour=trace] .card'],
  Plan: [
    '[data-tour=plan] .hero .title',
    '[data-tour=plan] .total .big',
    '[data-tour=plan] .plines li:last-child',
    '[data-tour=flags]',
    '[data-tour=plan] .apply',
  ],
  Blocked: ['[data-tour=refused]'],
  Approved: ['[data-tour=payoff]', '[data-tour=apply]'],
}

// Settled = highlight and callout unchanged for 20 frames in a row. Passed as a string
// because tsx wraps named inner functions in a helper the page does not have.
const SETTLE = `new Promise((res) => {
  let prev = '', same = 0
  const t0 = performance.now()
  const f = () => {
    const k = ['.tour .hole', '.tour .callout'].map((s) => {
      const r = document.querySelector(s)?.getBoundingClientRect()
      return r ? [r.x, r.y, r.width, r.height].map(Math.round).join() : ''
    }).join('|')
    same = k === prev ? same + 1 : 0
    prev = k
    if (same >= 20 || performance.now() - t0 > 10000) return res()
    requestAnimationFrame(f)
  }
  f()
})`
const tourSettled = (page: Page) => page.evaluate(SETTLE)

async function tourKeyProblems(page: Page, keys: string[]): Promise<string[]> {
  return page.evaluate((keys) => {
    const out: string[] = []
    const tour = document.querySelector<HTMLElement>('.tour')!
    const catcher = document.querySelector<HTMLElement>('.tour .catch')!
    const hole = document.querySelector<HTMLElement>('.tour .hole')!
    const callout = document.querySelector<HTMLElement>('.tour .callout')!
    // Let hit tests see through the dimmer, but not through the callout.
    tour.style.pointerEvents = catcher.style.pointerEvents = 'none'
    callout.style.pointerEvents = 'auto'
    for (const sel of keys) {
      const el = Array.from(document.querySelectorAll(sel)).find((e) => e.getClientRects().length)
      if (!el) {
        out.push(`${sel} missing`)
        continue
      }
      const r = el.getBoundingClientRect()
      const pts = [
        [r.left + 2, r.top + 2],
        [r.right - 2, r.top + 2],
        [r.left + 2, r.bottom - 2],
        [r.right - 2, r.bottom - 2],
        [(r.left + r.right) / 2, (r.top + r.bottom) / 2],
      ]
      const hidden = pts.map(([x, y]) => {
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return 'off screen'
        const hit = document.elementFromPoint(x, y)
        if (hit && (el === hit || el.contains(hit))) return ''
        if (!hit) return 'off screen'
        return `under ${hit.closest('.callout') ? 'the callout' : hit.tagName.toLowerCase() + (hit.className ? '.' + String(hit.className).split(' ')[0] : '')}`
      })
      const bad = hidden.find(Boolean)
      if (bad) out.push(`${sel} ${bad}`)
      const h = hole.getBoundingClientRect()
      if (r.top < h.top - 1 || r.bottom > h.bottom + 1) out.push(`${sel} outside the highlight`)
    }
    tour.style.pointerEvents = catcher.style.pointerEvents = callout.style.pointerEvents = ''
    return out
  }, keys)
}

async function phaseTour(browser: Browser) {
  for (const size of [DESK, LAPTOP, TABLET, ...PHONES]) {
    // First visit: the welcome sheet, then "Show me" starts the tour on the recorded Bus 14 run.
    const { c, page } = await ctx(browser, size, undefined, { tour: true })
    await page.waitForSelector('.welcome .sheet')
    await shot(page, 't00-welcome', size)
    await page.getByRole('button', { name: 'Show me' }).click()
    await page.waitForSelector('.welcome', { state: 'detached' })
    await page.waitForSelector('.tour .callout')
    const t0 = Date.now()
    for (let i = 1; ; i++) {
      await page.waitForFunction(() => !document.querySelector('.tour .busy'), null, { timeout: 30_000 })
      await page.waitForTimeout(300)
      await tourSettled(page)
      const name = `t${String(i).padStart(2, '0')}-tour-${size.name}`
      if (size.mobile) await checkFit(page, name)
      const tag = (await page.locator('.tour .tag').textContent())?.split('·')[1]?.trim() ?? ''
      for (const p of await tourKeyProblems(page, TOUR_KEYS[tag] ?? [])) layoutProblems.push(`${name} (${tag}): ${p}`)
      // The prefilled request must read in full, not scroll inside its box.
      if (size.mobile && tag === 'Ask') {
        const t = await page.evaluate(() => {
          const el = document.querySelector<HTMLTextAreaElement>('[data-tour=composer] textarea')!
          return { sh: el.scrollHeight, ch: el.clientHeight, len: el.value.length }
        })
        if (!t.len) layoutProblems.push(`${name} (${tag}): request box is empty`)
        if (t.sh > t.ch + 1) layoutProblems.push(`${name} (${tag}): request text hidden (${t.sh} > ${t.ch})`)
      }
      await page.screenshot({ path: join(out, `${name}.png`) })
      console.log('shot', `${name}.png`)
      const label = (await page.locator('.tour .nx').textContent())?.trim()
      await page.keyboard.press('ArrowRight')
      if (label === 'Done') break
    }
    await page.waitForSelector('.tour', { state: 'detached' })
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-tour'))
    console.log(`tour ${size.name}: ${((Date.now() - t0) / 1000).toFixed(1)}s, focus after: ${focused}`)
    await page.waitForTimeout(400)
    await page.screenshot({ path: join(out, `t99-tour-after-${size.name}.png`) })
    await c.close()
  }
}

// Drill-in: every id opens a detail. Desktop stacks drawers; phones use the lower pane.
async function phaseDrill(browser: Browser) {
  for (const size of [DESK, PHONE]) {
    const { c, page } = await ctx(browser, size)
    await runPreset(page, 'bus14-brakes')
    await waitDone(page)
    // On a phone the steps fold once the plan is up.
    if (await page.locator('.fbtn:visible').count()) await page.locator('.fbtn').click()
    await page.locator('.show .card').first().click()
    await page.waitForTimeout(500)
    await shot(page, 'd1-step-detail', size)
    await page.keyboard.press('Escape')
    await page.locator('.plan .flag').first().click()
    await page.waitForTimeout(500)
    await shot(page, 'd2-flag-detail', size)
    await page.keyboard.press('Escape')
    await apply(page)
    await page.waitForTimeout(6000)
    await newRequest(page)
    await runPreset(page, 'plow07-pump')
    await waitDone(page)
    await apply(page)
    await page.waitForTimeout(6000)

    await go(page, '/work-orders')
    await page.locator('tr[data-ref^="wo:"]').first().click()
    await page.waitForTimeout(500)
    await shot(page, 'd3-wo-detail', size)
    await page.locator('.dframe a.elink[href^="/assets/"]').first().click()
    await page.waitForTimeout(700)
    await shot(page, 'd4-asset-stacked', size)
    await page
      .locator('.dframe a.elink[href^="/parts/"]')
      .first()
      .click({ timeout: 3000 })
      .catch(async () => {
        await page
          .locator('.dframe .dtabs button', { hasText: 'Parts' })
          .click()
          .catch(() => {})
        await page.waitForTimeout(300)
        await page
          .locator('.dframe a.elink[href^="/parts/"]')
          .first()
          .click({ timeout: 3000 })
          .catch(() => {})
      })
    await page.waitForTimeout(500)
    await shot(page, 'd5-part-stacked', size)
    // Drill-in walks back one level at a time; no stacked closes.
    await page.locator('.dframe button[aria-label="Back"]').first().click()
    await page.waitForTimeout(600)
    await shot(page, 'd6-back-one-level', size)
    await go(page, '/review')
    await page.locator('tr[data-ref^="po:"]').first().click()
    await page.waitForTimeout(500)
    await shot(page, 'd7-po-detail', size)
    await c.close()

    // Deep link straight to a full page.
    const d = await ctx(browser, size)
    await d.page.goto(`${BASE}/assets/BUS-14`)
    await d.page.waitForSelector('.dframe')
    await d.page.waitForTimeout(1500)
    await shot(d.page, 'd8-asset-deeplink', size)
    await d.c.close()
  }
}

// Table layout: a long table scrolled, short ones filling, detail tabs.
async function phaseTables(browser: Browser) {
  for (const size of [DESK, ...PHONES]) {
    const { c, page } = await ctx(browser, size)
    await shot(page, 't0-console-idle', size)
    await page.locator('textarea').fill('x'.repeat(540))
    await shot(page, 't0b-console-near-limit', size)
    await page.locator('textarea').fill('Bus 22 no heat, driver says the defroster')
    await go(page, '/parts')
    await shot(page, 't1-parts', size)
    await checkStickyScroll(page, `parts-${size.name}`)
    await shot(page, 't2-parts-scrolled', size)
    await go(page, '/review')
    await shot(page, 't3-review', size)
    if (size.mobile) {
      await page.locator('.mtabs button', { hasText: 'Audit' }).click()
      await shot(page, 't3b-review-audit', size)
    }
    await go(page, '/map')
    await page.locator('tr[data-ref="asset:BUS-14"]').click()
    await page.waitForTimeout(500)
    await page.locator('.dframe .dtabs button', { hasText: 'Work orders' }).click()
    await shot(page, 't4-asset-wo-tab', size)
    await page.locator('.dframe .dtabs button', { hasText: 'Parts used' }).click()
    await shot(page, 't4b-asset-parts-empty', size)
    await page.keyboard.press('Escape')
    await go(page, '/parts')
    await page.locator('tr[data-ref^="part:"]').first().click()
    await page.waitForTimeout(500)
    await shot(page, 't5-part-where-used', size)
    await page.keyboard.press('Escape')
    await go(page, '/evals')
    await page.waitForSelector('.evals')
    await shot(page, 't6-evals', size)
    await go(page, '/work-orders')
    await page.locator('#woq').fill('zzzz')
    await shot(page, 't7-wo-empty', size)
    await c.close()
  }
}

// Every toast variant, a tooltip and a help popover.
async function phaseToasts(browser: Browser) {
  for (const size of [DESK, PHONE]) {
    const { c, page } = await ctx(browser, size)
    await page.selectOption('select.role-select', 'technician')
    await page.waitForTimeout(400)
    await shot(page, 'n1-toast-info', size)
    await runPreset(page, 'bus14-brakes')
    await waitDone(page)
    await apply(page)
    await page.waitForTimeout(700)
    await shot(page, 'n2-toast-blocked', size)
    await page.selectOption('select.role-select', 'fleet_manager')
    await page.waitForTimeout(5500)
    await newRequest(page)
    await runPreset(page, 'plow07-pump')
    await waitDone(page)
    await apply(page)
    await page.waitForTimeout(700)
    await shot(page, 'n3-toast-applied-review', size)
    await page.waitForTimeout(6500)
    if (!size.mobile) {
      await page
        .locator('.plan .plines [title], .plan .hero [title]')
        .first()
        .hover()
        .catch(() => {})
      await page.waitForTimeout(700)
      await shot(page, 'n4-tooltip', size)
    }
    await page.mouse.move(5, 5)
    await page.locator('.plan .help button').first().click()
    await page.waitForTimeout(400)
    await shot(page, 'n5-help-popover', size)
    await c.close()
  }
}

async function phaseCap(browser: Browser, invite: string) {
  for (const size of [DESK, PHONE]) {
    const { c, page } = await ctx(browser, size, invite)
    await shot(page, '16-cap-reached', size)
    await c.close()
  }
}

prepData()
const invite = mintInvite()
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' })
let server = await startServer('2')
try {
  if (process.env.SHOTS_ONLY === 'tour') await phaseTour(browser)
  else await phaseTables(browser)
  if (!process.env.SHOTS_ONLY) {
    await phaseTour(browser)
    await phaseNormal(browser, invite)
    await phaseMapFallback(browser)
    await phaseDrill(browser)
    await phaseToasts(browser)
  }
  if (process.env.SHOTS_ONLY !== 'tour') {
    server.kill()
    await new Promise((r) => setTimeout(r, 500))
    server = await startServer('0')
    await phaseCap(browser, invite)
  }
} finally {
  server.kill()
  await browser.close()
}
writeFileSync(join(out, 'console.txt'), consoleProblems.join('\n') + '\n')
layoutProblems.push(...[...affordance].map((p) => `affordance: ${p}`))
layoutProblems.push(...[...touch].map((p) => `touch: ${p}`))
writeFileSync(join(out, 'layout.txt'), layoutProblems.join('\n') + '\n')
console.log(layoutProblems.length ? `layout problems: ${layoutProblems.length} (shots/layout.txt)` : 'layout: phones fit, no page scroll')
console.log(consoleProblems.length ? `console problems: ${consoleProblems.length} (shots/console.txt)` : 'console: clean')
if (layoutProblems.length) process.exitCode = 1
