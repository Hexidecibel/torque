// npm run dev: the API (restarts on change) plus Vite with hot reload, proxying /api.
// Dev state lives in state/dev so it never touches a deployed instance's ledger.
import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const bin = (name: string) => path.join(root, 'node_modules', '.bin', name)
const port = process.env.PORT || '3000'
const env = {
  ...process.env,
  NODE_ENV: 'development',
  PORT: port,
  TORQUE_STATE_DIR: process.env.TORQUE_STATE_DIR || path.join(root, 'state', 'dev'),
  // A local key is yours to spend, so dev skips the invite gate. The daily cap still applies.
  TORQUE_OPEN_LIVE: process.env.TORQUE_OPEN_LIVE ?? '1',
}

const children: ChildProcess[] = [
  spawn(bin('tsx'), ['watch', 'src/server/index.ts'], { cwd: root, env, stdio: 'inherit' }),
  spawn(bin('vite'), [], { cwd: root, env, stdio: 'inherit' }),
]
const stop = () => children.forEach((c) => c.kill())
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
for (const c of children)
  c.on('exit', (code) => {
    stop()
    process.exitCode = code ?? 0
  })
