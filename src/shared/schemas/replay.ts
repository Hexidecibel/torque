// A recorded live run (data/replays/*.json). Loaded and checked at startup:
// each tool result must still match its tool's output schema, so a recording
// that drifted from the code fails loudly instead of replaying stale shapes.
import { z } from 'zod'
import { IsoDateTime, UsdMetered } from './common'
import { Role } from './domain'
import { TraceEvent } from './events'
import { READ_TOOL_NAMES, ToolError, ToolOutputs, type ReadToolName } from './tools'

export const Recording = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    prompt: z.string().min(1),
    role: Role,
    model: z.string(),
    promptVersion: z.string(),
    recordedAt: IsoDateTime,
    costUsd: UsdMetered,
    events: z.array(z.object({ t: z.int().nonnegative(), e: TraceEvent })).min(1),
  })
  .superRefine((rec, ctx) => {
    rec.events.forEach(({ e }, i) => {
      if (e.type !== 'tool_result') return
      if (!(READ_TOOL_NAMES as readonly string[]).includes(e.name)) {
        ctx.addIssue({ code: 'custom', path: ['events', i, 'e', 'name'], message: `Unknown tool "${e.name}"` })
        return
      }
      const schema = e.isError ? ToolError : ToolOutputs[e.name as ReadToolName]
      const r = schema.safeParse(e.output)
      for (const issue of r.error?.issues ?? []) {
        ctx.addIssue({ code: 'custom', path: ['events', i, 'e', 'output', ...issue.path.map(String)], message: issue.message })
      }
    })
  })
export type Recording = z.infer<typeof Recording>
