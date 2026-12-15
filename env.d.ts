/// <reference types="vite/client" />

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<{}, {}, any>;
  export default component;
}

interface ImportMetaEnv {
  /** Asset data base URL; "" serves from this checkout's public/ (see src/config/assets.ts). */
  readonly VITE_ASSET_BASE?: string;
}
