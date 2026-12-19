// bin/invite: mint, list and revoke invite keys. Keys are stored only as
// SHA-256 hashes in state/invites.json (gitignored); the raw key is printed once.
import '../env'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { DEFAULT_KEY_CAP_USD, STATE_DIR, hashKey, keySpend, loadInvites, writeJsonAtomic } from '../spend'

const BASE = process.env.TORQUE_PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`
const file = path.join(STATE_DIR, 'invites.json')
const args = process.argv.slice(2)
const data = structuredClone(loadInvites())

function usage(): never {
  console.error('usage: bin/invite <label> [--cap USD] | --list | --revoke <label|id>')
  process.exit(2)
}

if (!args.length) usage()
if (args[0] === '--list') {
  if (!data.invites.length) console.log('(no invites)')
  for (const i of data.invites) {
    console.log(
      `${i.id}  ${i.label.padEnd(14)} cap $${i.capUsd.toFixed(2)}  spent $${keySpend(i.id).toFixed(3)}  ${i.revoked ? 'REVOKED' : 'active'}  ${i.createdAt.slice(0, 10)}`,
    )
  }
} else if (args[0] === '--revoke') {
  const who = args[1] ?? usage()
  const hits = data.invites.filter((i) => (i.id === who || i.label === who) && !i.revoked)
  if (!hits.length) {
    console.error(`no active invite "${who}"`)
    process.exit(1)
  }
  for (const h of hits) h.revoked = true
  writeJsonAtomic(file, data)
  console.log(`revoked ${hits.map((h) => `${h.label} (${h.id})`).join(', ')}`)
} else {
  const label = args[0]
  if (!/^[A-Za-z0-9_.-]{1,32}$/.test(label)) usage()
  const capIdx = args.indexOf('--cap')
  const capUsd = capIdx > 0 ? Number(args[capIdx + 1]) : DEFAULT_KEY_CAP_USD
  if (!(capUsd > 0 && capUsd <= 20)) usage()
  const key = randomBytes(18).toString('base64url')
  const id = `inv_${randomBytes(4).toString('hex')}`
  data.invites.push({ id, label, hash: hashKey(key), createdAt: new Date().toISOString(), capUsd, revoked: false })
  writeJsonAtomic(file, data)
  console.log(`${label} (${id}), total spend cap $${capUsd.toFixed(2)}`)
  console.log(`${BASE}/?k=${key}`)
}
