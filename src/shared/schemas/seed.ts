// data/seed.json. Parsed once at startup; a bad seed stops the server with the
// offending paths rather than surfacing later as a broken page.
import { z } from 'zod'
import { Asset, LaborGuideEntry, Org, Part, Role, RoleDef, User, WorkOrder, Yard } from './domain'

export const Seed = z.object({
  org: Org,
  yards: z.array(Yard),
  users: z.array(User),
  roles: z.record(Role, RoleDef),
  assets: z.array(Asset),
  parts: z.array(Part),
  workOrders: z.array(WorkOrder),
  laborGuide: z.array(LaborGuideEntry),
})
export type Seed = z.infer<typeof Seed>
