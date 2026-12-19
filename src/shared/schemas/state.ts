// Server state files in state/ (invites and the spend ledger).
import { z } from 'zod'
import { IsoDate, IsoDateTime, UsdMetered } from './common'

export const InviteRecord = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  label: z.string().min(1).max(60),
  // SHA-256 of the raw key; the key itself is never stored.
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  createdAt: IsoDateTime,
  capUsd: UsdMetered,
  revoked: z.boolean(),
})
export type InviteRecord = z.infer<typeof InviteRecord>

export const InviteFile = z.object({ invites: z.array(InviteRecord) })
export type InviteFile = z.infer<typeof InviteFile>

export const SpendFile = z.object({
  day: IsoDate,
  totalUsd: UsdMetered,
  byKey: z.record(z.string(), UsdMetered),
  liveRuns: z.int().nonnegative(),
})
export type SpendFile = z.infer<typeof SpendFile>
