// Local config: .env (secrets) and state/override.env (spend tunables written by bin/set-cap).
// Values already in the environment win, so a process manager can still set everything.
import { existsSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
const stateDir = process.env.TORQUE_STATE_DIR || path.join(root, 'state')
for (const file of [path.join(root, '.env'), path.join(stateDir, 'override.env')]) {
  if (existsSync(file)) process.loadEnvFile(file)
}
