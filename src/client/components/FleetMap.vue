<script setup lang="ts">
// Asset dots on a dark vector map. If MapLibre or the tiles fail, it emits
// `failed` and the parent shows the asset table instead (no error text).
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Map as MlMap, Marker } from 'maplibre-gl'
import { fleetStatus, type Asset, type FleetStatus } from '../lib/fleet'
import { focusAsset } from '../lib/api'
import { isMobile } from '../lib/router'

// only: show just the markers with this status (the legend filter); null shows all.
const props = defineProps<{ assets: Asset[]; selected?: string | null; mini?: boolean; only?: FleetStatus | null }>()
const emit = defineEmits<{ select: [id: string]; failed: []; ready: [] }>()
const el = ref<HTMLDivElement | null>(null)
let map: MlMap | null = null
// Panes resize without a window resize (split handle), so watch the box itself.
let ro: ResizeObserver | null = null
const markers = new Map<string, { m: Marker; dot: HTMLElement }>()
let dead = false

function fail() {
  if (dead) return
  dead = true
  map?.remove()
  map = null
  emit('failed')
}

onMounted(async () => {
  const timer = setTimeout(fail, 10000)
  try {
    const { default: ml, STYLE_URL } = await import('../lib/maplib')
    if (dead || !el.value) return
    const pts = props.assets.filter((a) => a.location)
    const bounds = new ml.LngLatBounds()
    for (const a of pts) bounds.extend([a.location!.lng, a.location!.lat])
    map = new ml.Map({
      container: el.value,
      style: STYLE_URL,
      ...(pts.length === 1
        ? { center: [pts[0].location!.lng, pts[0].location!.lat] as [number, number], zoom: 12 }
        : { bounds, fitBoundsOptions: { padding: props.mini ? 18 : isMobile.value ? 28 : 60 } }),
      interactive: !props.mini,
      attributionControl: props.mini ? false : { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    })
    map.touchZoomRotate?.disableRotation()
    ro = new ResizeObserver(() => map?.resize())
    ro.observe(el.value)
    map.on('error', (e) => {
      if (!map?.loaded() && (e as { error?: { status?: number } }).error) fail()
    })
    // The dark style names a sprite it doesn't ship; give it a blank so the console stays quiet.
    map.on('styleimagemissing', (e: { id: string }) => {
      if (!map?.hasImage(e.id)) map?.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) })
    })
    map.once('load', () => {
      clearTimeout(timer)
      // A phone has no room for the open credits strip; it stays one tap away on the (i).
      if (isMobile.value) el.value?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      emit('ready')
    })
    for (const a of pts) {
      // The mini map is a picture, so its dots are not buttons.
      const dot = document.createElement(props.mini ? 'span' : 'button')
      dot.className = `mdot ${fleetStatus(a)}`
      // MapLibre gives a marker role=button unless it already has a role.
      if (props.mini) {
        dot.setAttribute('role', 'presentation')
        dot.setAttribute('aria-hidden', 'true')
      } else {
        ;(dot as HTMLButtonElement).type = 'button'
        dot.setAttribute('aria-label', a.id)
        dot.title = a.id
      }
      if (!props.mini)
        dot.addEventListener('click', (ev) => {
          ev.stopPropagation()
          emit('select', a.id)
        })
      const m = new ml.Marker({ element: dot }).setLngLat([a.location!.lng, a.location!.lat]).addTo(map)
      markers.set(a.id, { m, dot })
    }
    sync()
  } catch {
    clearTimeout(timer)
    fail()
  }
})
onBeforeUnmount(() => {
  ro?.disconnect()
  dead = true
  map?.remove()
})

function sync() {
  for (const [id, { dot }] of markers) dot.classList.toggle('sel', id === props.selected)
  showOnly()
}
function showOnly() {
  for (const a of props.assets) {
    const d = markers.get(a.id)?.dot
    if (d) d.style.display = !props.only || fleetStatus(a) === props.only ? '' : 'none'
  }
}
watch(() => props.only, showOnly)
watch(
  () => props.selected,
  (id) => {
    sync()
    const a = id && props.assets.find((x) => x.id === id)
    if (map && a && a.location && !props.mini) map.easeTo({ center: [a.location.lng, a.location.lat], duration: 400 })
  },
)
watch(
  () => props.assets.map((a) => fleetStatus(a)).join(),
  () => {
    for (const a of props.assets) {
      const d = markers.get(a.id)?.dot
      if (d) d.className = `mdot ${fleetStatus(a)}${a.id === props.selected ? ' sel' : ''}`
    }
    showOnly()
  },
)
// Pulse the asset the agent is reading.
watch(focusAsset, (f) => {
  const d = f && markers.get(f.id)?.dot
  if (!d) return
  d.classList.remove('pulse')
  void d.offsetWidth
  d.classList.add('pulse')
  setTimeout(() => d.classList.remove('pulse'), 1800)
})
</script>

<template>
  <div ref="el" class="fmap" :class="{ mini }" />
</template>

<style>
.fmap {
  width: 100%;
  height: 100%;
  background: #111214;
}
.fmap .maplibregl-ctrl-attrib {
  background: rgba(14, 15, 17, 0.8);
  font-size: 10px;
}
.fmap .maplibregl-ctrl-attrib a {
  color: var(--text-3);
}
.mdot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  padding: 0;
  cursor: pointer;
  border: 1.5px solid #0e0f11;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.15);
}
.mdot {
  position: relative;
  transition: transform 0.1s;
}
/* a finger-sized hit area around the 10px dot */
.mdot::after {
  content: '';
  position: absolute;
  inset: -9px;
  border-radius: 50%;
}
.mdot:hover {
  transform: scale(1.35);
}
.mdot:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.fmap.mini .mdot {
  width: 7px;
  height: 7px;
  border-width: 1px;
  cursor: default;
  pointer-events: none;
}
.mdot.ok {
  --c: var(--ok);
  background: var(--ok);
}
.mdot.pm {
  --c: var(--warn);
  background: var(--warn);
}
.mdot.insp {
  --c: var(--orange);
  background: var(--orange);
}
.mdot.oos {
  --c: var(--bad);
  background: var(--bad);
}
.mdot.sel {
  box-shadow: 0 0 0 2px #fff;
  z-index: 2;
}
.mdot.pulse {
  animation: mpulse 1.6s ease-out 1;
  z-index: 3;
}
@keyframes mpulse {
  0% {
    box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.9);
  }
  100% {
    box-shadow: 0 0 0 16px rgba(255, 255, 255, 0);
  }
}
/* phone: a full 44px target with the dot drawn in the middle */
@media (max-width: 760px) {
  .fmap:not(.mini) .mdot {
    width: 44px;
    height: 44px;
    border: 0;
    box-shadow: none;
    background: transparent;
  }
  .fmap:not(.mini) .mdot::after {
    display: none;
  }
  .fmap:not(.mini) .mdot::before {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    width: 14px;
    height: 14px;
    margin: -7px 0 0 -7px;
    box-sizing: border-box;
    border-radius: 50%;
    background: var(--c);
    border: 1.5px solid #0e0f11;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.15);
  }
  .fmap:not(.mini) .mdot:hover {
    transform: none;
  }
  .fmap:not(.mini) .mdot:active::before {
    transform: scale(1.3);
  }
  .fmap:not(.mini) .mdot.sel::before {
    box-shadow: 0 0 0 2.5px #fff;
  }
  .fmap:not(.mini) .mdot.pulse {
    animation: none;
  }
  .fmap:not(.mini) .mdot.pulse::before {
    animation: mpulse 1.6s ease-out 1;
  }
  /* credits: a dark 44px (i) that opens into a strip */
  .fmap .maplibregl-ctrl-attrib.maplibregl-compact {
    box-sizing: border-box;
    min-height: 44px;
    padding: 0 44px 0 0;
    border-radius: 22px;
    background: rgba(14, 15, 17, 0.85);
  }
  .fmap .maplibregl-ctrl-attrib.maplibregl-compact-show {
    padding: 12px 48px 12px 14px;
  }
  .fmap .maplibregl-ctrl-attrib-button {
    width: 44px;
    height: 44px;
    border-radius: 22px;
    background-color: transparent;
    background-position: center;
    background-repeat: no-repeat;
    background-size: 24px;
    filter: invert(0.8);
  }
}
@media (prefers-reduced-motion: reduce) {
  .mdot.pulse,
  .fmap:not(.mini) .mdot.pulse::before {
    animation: none;
    box-shadow: 0 0 0 3px #fff;
  }
}
</style>
