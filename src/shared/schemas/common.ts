// Wire primitives shared by every schema.
//
// Dates travel as ISO-8601 strings, never Date objects: a calendar date
// ("2026-12-21") for anything a person schedules, a UTC timestamp for anything
// the server records. Money is integer cents. The one exception is API usage
// cost (costUsd), a metered estimate with sub-cent precision that is never
// mixed into fleet money.
import { z } from 'zod'

export const IsoDate = z.iso.date()
export const IsoDateTime = z.iso.datetime()

export const Cents = z.int().nonnegative()
export const UsdMetered = z.number().nonnegative()

export const ASSET_PREFIXES = ['BUS', 'PATROL', 'PLOW', 'REF', 'PU', 'VAN', 'LDR', 'SWP', 'AMB'] as const
export const AssetId = z.string().regex(/^(BUS|PATROL|PLOW|REF|PU|VAN|LDR|SWP|AMB)-\d{1,3}$/, 'Expected an asset id like BUS-14')
export const WorkOrderId = z.string().regex(/^WO-\d{4,6}$/, 'Expected a work order id like WO-26102')
export const PoId = z.string().regex(/^PO-\d{4,6}$/, 'Expected a purchase order id like PO-7101')
export const PartNo = z.string().regex(/^[A-Z0-9][A-Z0-9.-]{1,19}$/, 'Expected a part number like BP-4410')
export const PlanId = z.string().regex(/^plan_[0-9a-f]{12}$/, 'Expected a plan id')
export const RunId = z.string().regex(/^run_[0-9a-f]{12}$/, 'Expected a run id')
export const VmrsCode = z.string().regex(/^\d{3}$/)
