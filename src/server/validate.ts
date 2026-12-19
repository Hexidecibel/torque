// zod at the edges: request bodies, files read at startup.
import type { Context } from 'hono'
import type { z } from 'zod'

// Field path -> first message, the shape the 400 response carries.
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const i of error.issues) {
    const key = i.path.join('.') || '_'
    out[key] ??= i.message
  }
  return out
}

// For data files the app cannot run without. A bad file stops startup with
// the file name and the failing paths, instead of breaking a page later.
export function parseOrDie<T extends z.ZodType>(schema: T, data: unknown, source: string): z.infer<T> {
  const r = schema.safeParse(data)
  if (r.success) return r.data
  const lines = r.error.issues.slice(0, 12).map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`)
  const more = r.error.issues.length > 12 ? `\n  ...and ${r.error.issues.length - 12} more` : ''
  throw new Error(`${source} does not match its schema:\n${lines.join('\n')}${more}`)
}

// Parses and validates a JSON body. On failure the caller returns the 400
// as-is: { error, fields }, never a stack. A missing or malformed body is
// validated as {} so the field errors still say what was expected.
export async function readBody<T extends z.ZodType>(
  c: Context, schema: T,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; res: Response }> {
  let raw: unknown = {}
  try {
    raw = await c.req.json()
  } catch {
    raw = {}
  }
  const r = schema.safeParse(raw)
  if (r.success) return { ok: true, data: r.data }
  const fields = fieldErrors(r.error)
  const first = Object.values(fields)[0]
  return { ok: false, res: c.json({ error: first ?? 'Invalid request.', fields }, 400) }
}
