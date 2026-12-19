import { beforeEach, describe, expect, it } from 'vitest'
import path from 'node:path'
import { createApp } from '../src/server/app'
import { decideMode, hashKey, parseInviteArgs, STATE_DIR, writeJsonAtomic, _resetSpendForTests } from '../src/server/spend'
import { bus14Responses, scripted } from './fixtures'

const KEY = 'testkey_abcdefghijklmnop'
let responses = bus14Responses()
const app = createApp({ client: () => scripted(responses), secureCookies: true, replaySpeed: 1000 })

function cookieOf(res: Response, name: string): string | undefined {
  const all = res.headers.getSetCookie?.() ?? []
  const c = all.find((x) => x.startsWith(`${name}=`))
  return c?.split(';')[0]
}
async function session() {
  const res = await app.request('/api/state')
  return cookieOf(res, 'tq_sid')!
}
const post = (url: string, body: unknown, cookie: string) =>
  app.request(url, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) })

function sseEvents(body: string) {
  return body
    .split('\n\n')
    .map((b) => b.split('\n').find((l) => l.startsWith('data: ')))
    .filter(Boolean)
    .map((l) => JSON.parse(l!.slice(6)))
}

beforeEach(() => {
  _resetSpendForTests()
  delete process.env.TORQUE_DAILY_CAP_USD
  process.env.ANTHROPIC_API_KEY = 'sk-test-not-real'
  writeJsonAtomic(path.join(STATE_DIR, 'invites.json'), {
    invites: [{ id: 'inv_1', label: 'test', hash: hashKey(KEY), createdAt: '2026-12-18T00:00:00Z', capUsd: 1, revoked: false }],
  })
  responses = bus14Responses()
})

describe('http surface', () => {
  it('sets security headers on every response', async () => {
    for (const url of ['/api/state', '/api/nope']) {
      const res = await app.request(url)
      expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
      expect(res.headers.get('content-security-policy')).toContain("script-src 'self'")
      expect(res.headers.get('strict-transport-security')).toContain('max-age')
      expect(res.headers.get('x-content-type-options')).toBe('nosniff')
      expect(res.headers.get('referrer-policy')).toBeTruthy()
    }
  })
  it('rejects oversized bodies and bad input with friendly JSON', async () => {
    const sid = await session()
    const big = await post('/api/runs', { prompt: 'x'.repeat(20_000) }, sid)
    expect(big.status).toBe(413)
    const long = await post('/api/runs', { prompt: 'x'.repeat(700) }, sid)
    expect(long.status).toBe(400)
    expect((await long.json()).error).toMatch(/characters/)
    const bad = await app.request('/api/role', {
      method: 'POST',
      headers: { cookie: sid, 'content-type': 'application/json' },
      body: '{not json',
    })
    expect(bad.status).toBe(400)
  })
  it('invite link sets an httpOnly cookie and strips the key from the URL', async () => {
    const res = await app.request(`/?k=${KEY}`)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/')
    const set = (res.headers.getSetCookie?.() ?? []).join(';')
    expect(set).toMatch(/tq_inv=/)
    expect(set).toMatch(/HttpOnly/i)
    expect(set).toMatch(/Secure/i)
    const bogus = await app.request('/?k=nope')
    expect(bogus.status).toBe(302)
    expect(cookieOf(bogus, 'tq_inv')).toBeUndefined()
  })
  it('two sessions are isolated', async () => {
    const a = await session()
    const b = await session()
    expect(a).not.toBe(b)
    await post('/api/role', { role: 'technician' }, a)
    const sa = await (await app.request('/api/state', { headers: { cookie: a } })).json()
    const sb = await (await app.request('/api/state', { headers: { cookie: b } })).json()
    expect(sa.role).toBe('technician')
    expect(sb.role).toBe('fleet_manager')
  })
})

describe('runs', () => {
  it('without an invite: replay mode with the invite-only banner, never an error', async () => {
    const sid = await session()
    const res = await post('/api/runs', { prompt: 'Bus 14 grinding brakes' }, sid)
    expect(res.status).toBe(200)
    const ev = sseEvents(await res.text())
    expect(ev[0]).toMatchObject({ type: 'run_started', mode: 'replay' })
    expect(ev[0].reason).toMatch(/invite-only/)
    expect(ev.find((e) => e.type === 'plan')).toBeTruthy()
    expect(ev.at(-1)).toMatchObject({ type: 'done', costUsd: 0 })
    expect(ev.some((e) => e.type === 'error')).toBe(false)
  })
  it('with an invite: live run through the agent; then apply blocked after a role switch', async () => {
    const sid = await session()
    const cookie = `${sid}; tq_inv=${KEY}`
    const res = await post('/api/runs', { prompt: 'Bus 14 grinding brakes' }, cookie)
    const ev = sseEvents(await res.text())
    expect(ev[0]).toMatchObject({ type: 'run_started', mode: 'live' })
    const plan = ev.find((e) => e.type === 'plan')
    expect(plan).toBeTruthy()
    await post('/api/role', { role: 'technician' }, cookie)
    const blocked = await (await post(`/api/plans/${plan.planId}/apply`, {}, cookie)).json()
    expect(blocked.result.ok).toBe(false)
    expect(blocked.state.audit[0].action).toBe('apply_blocked')
    await post('/api/role', { role: 'fleet_manager' }, cookie)
    const ok = await (await post(`/api/plans/${plan.planId}/apply`, {}, cookie)).json()
    expect(ok.result.ok).toBe(true)
    expect(ok.state.workOrders[0].planId).toBe(plan.planId)
    const st = await (await app.request('/api/state', { headers: { cookie } })).json()
    expect(st.spend.spentTodayUsd).toBeGreaterThan(0)
  })
  it('tour runs replay even with an invite, and spend nothing', async () => {
    const sid = await session()
    const cookie = `${sid}; tq_inv=${KEY}`
    const ev = sseEvents(await (await post('/api/runs', { prompt: 'Bus 14 grinding brakes', tour: true }, cookie)).text())
    expect(ev[0]).toMatchObject({ type: 'run_started', mode: 'replay' })
    expect(ev.at(-1)).toMatchObject({ type: 'done', costUsd: 0 })
    const st = await (await app.request('/api/state', { headers: { cookie } })).json()
    expect(st.spend.spentTodayUsd).toBe(0)
  })
  it('daily cap reached: invited visitor falls back to replay with a banner', async () => {
    process.env.TORQUE_DAILY_CAP_USD = '0.01'
    const sid = await session()
    const cookie = `${sid}; tq_inv=${KEY}`
    await (await post('/api/runs', { prompt: 'Bus 14 grinding brakes' }, cookie)).text() // live, costs ~$0.03
    const st = await (await app.request('/api/state', { headers: { cookie } })).json()
    expect(st.spend.mode).toBe('replay')
    expect(st.spend.reason).toMatch(/budget|cap|limit/i)
    const ev = sseEvents(await (await post('/api/runs', { prompt: 'Bus 14 grinding brakes' }, cookie)).text())
    expect(ev[0]).toMatchObject({ type: 'run_started', mode: 'replay' })
    expect(ev.some((e) => e.type === 'error')).toBe(false)
  })
  it('a revoked invite is treated as no invite', async () => {
    writeJsonAtomic(path.join(STATE_DIR, 'invites.json'), {
      invites: [{ id: 'inv_1', label: 'test', hash: hashKey(KEY), createdAt: '2026-12-18T00:00:00Z', capUsd: 1, revoked: true }],
    })
    const sid = await session()
    const st = await (await app.request('/api/state', { headers: { cookie: `${sid}; tq_inv=${KEY}` } })).json()
    expect(st.spend).toMatchObject({ mode: 'replay', invited: false })
  })
  it('responses never leak paths or stacks', async () => {
    const sid = await session()
    const res = await app.request('/api/state', { headers: { cookie: sid } })
    const body = await res.text()
    expect(body).not.toMatch(/\/home\/|node_modules|at .*\.ts:\d+|sk-test/)
  })
})

describe('live mode without an invite', () => {
  beforeEach(() => _resetSpendForTests())

  it('needs an invite by default', () => {
    process.env.ANTHROPIC_API_KEY = 'test-key'
    try {
      expect(decideMode(null, '127.0.0.1')).toEqual({ mode: 'replay', reason: 'no_invite' })
    } finally {
      delete process.env.ANTHROPIC_API_KEY
    }
  })

  it('opens to everyone with TORQUE_OPEN_LIVE=1 (local dev), still behind the key and caps', () => {
    process.env.TORQUE_OPEN_LIVE = '1'
    delete process.env.ANTHROPIC_API_KEY
    try {
      expect(decideMode(null, '127.0.0.1')).toEqual({ mode: 'replay', reason: 'no_api_key' })
      process.env.ANTHROPIC_API_KEY = 'test-key'
      expect(decideMode(null, '127.0.0.1')).toEqual({ mode: 'live' })
    } finally {
      delete process.env.TORQUE_OPEN_LIVE
      delete process.env.ANTHROPIC_API_KEY
    }
  })
})

describe('bin/invite args', () => {
  it('treats --help and -h as usage, never a label', () => {
    expect(parseInviteArgs(['--help']).cmd).toBe('help')
    expect(parseInviteArgs(['-h']).cmd).toBe('help')
    expect(parseInviteArgs([]).cmd).toBe('help')
    expect(parseInviteArgs(['alice', '--help']).cmd).toBe('help')
  })
  it('refuses unknown flags and flag-like labels', () => {
    for (const a of [
      ['--hlep'],
      ['-x'],
      ['-alice'],
      ['alice', '--cpa', '2'],
      ['alice', 'bob'],
      ['--revoke'],
      ['--revoke', '--all'],
      ['--list', 'x'],
    ])
      expect(parseInviteArgs(a).cmd, a.join(' ')).toBe('error')
  })
  it('mints with a valid label and cap', () => {
    expect(parseInviteArgs(['alice'])).toEqual({ cmd: 'mint', label: 'alice', capUsd: 1 })
    expect(parseInviteArgs(['a.b-c', '--cap', '2.5'])).toEqual({ cmd: 'mint', label: 'a.b-c', capUsd: 2.5 })
    expect(parseInviteArgs(['alice', '--cap', '50']).cmd).toBe('error')
    expect(parseInviteArgs(['--revoke', 'alice'])).toEqual({ cmd: 'revoke', who: 'alice' })
  })
})
