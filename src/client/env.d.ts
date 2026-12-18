/// <reference types="vite/client" />
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}

declare module 'maplibre-gl/dist/maplibre-gl-csp.js' {
  const lib: unknown
  export default lib
}
