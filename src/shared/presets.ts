// Suggested prompts. The chip ones are the problem cards on the first screen; every
// preset has a recorded run in data/replays/ (bin/record-replays), which is
// what visitors without an invite key see.
import type { Preset } from './schemas'

export const PRESETS: Preset[] = [
  {
    id: 'bus14-brakes',
    label: 'Bus 14 grinding brakes',
    assetId: 'BUS-14',
    chip: true,
    prompt: 'DVIR on Bus 14: grinding front brakes at low speed, pulls left under braking. Driver says its getting worse. Build me a plan.',
  },
  {
    id: 'plow07-pump',
    label: 'Plow 07 pump failure',
    assetId: 'PLOW-07',
    chip: true,
    prompt: 'Plow 07 towed in off the storm route, no hyd pressure, plow and wing wont lift. Pump whined last week. Need it back out asap.',
  },
  {
    id: 'patrol22-trans',
    label: 'Patrol 22 harsh shifting',
    assetId: 'PATROL-22',
    chip: true,
    prompt: 'Patrol 22, deputy says harsh 3-4 shift and CEL on, pulled P0751. Plan the repair.',
  },
  {
    id: 'ref03-packer',
    label: 'Refuse 03 packer leak',
    assetId: 'REF-03',
    chip: true,
    prompt: 'Refuse 03 packer cyl leaking on route, puddle under the hopper. Was weeping at last PM-B. Plan the fix.',
  },
  {
    id: 'patrol09-trans',
    label: 'Patrol 09 slipping',
    assetId: 'PATROL-09',
    chip: false,
    prompt: 'Patrol 09 slipping on the 2-3 under load, deputy says harsh when it catches. Warranty job? Plan it.',
  },
]
