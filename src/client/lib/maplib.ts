// MapLibre, loaded only when a map is on screen. The CSP build plus a
// same-origin worker file means no eval and no blob: workers.
import maplibregl from 'maplibre-gl/dist/maplibre-gl-csp.js'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-csp-worker.js?url'
import 'maplibre-gl/dist/maplibre-gl.css'

const lib = maplibregl as unknown as typeof import('maplibre-gl')
lib.setWorkerUrl(workerUrl)
export default lib
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'
