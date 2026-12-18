// VMRS (Vehicle Maintenance Reporting Standards, maintained by ATA's
// Technology & Maintenance Council) codes every repair as
// System-Assembly-Component, e.g. 013-xxx-xxx for brakes. This demo codes work
// orders and parts at the SYSTEM level only (the first three digits); I did not
// want to invent assembly/component numbers I can't verify.
// The system codes follow the published VMRS list as best I can tell.
export const VMRS_SYSTEM: Record<string, { code: string; label: string }> = {
  hvac: { code: '001', label: 'Air conditioning, heating and ventilation' },
  body: { code: '002', label: 'Cab and sheet metal' },
  brakes: { code: '013', label: 'Brakes' },
  steering: { code: '015', label: 'Steering' },
  suspension: { code: '016', label: 'Suspension' },
  tires: { code: '017', label: 'Tires, tubes, liners and valves' },
  transmission: { code: '027', label: 'Transmission, automatic' },
  drivetrain: { code: '024', label: 'Drive shaft' },
  electrical: { code: '031', label: 'Charging system' },
  lighting: { code: '034', label: 'Lighting system' },
  engine: { code: '045', label: 'Power plant' },
  hydraulics: { code: '065', label: 'Hydraulic system' },
  inspection: { code: '000', label: 'Inspection (no system code)' },
  other: { code: '000', label: 'Unassigned' },
}
export const vmrsCode = (system: string) => VMRS_SYSTEM[system]?.code ?? '000'
