/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CINATOKEN_ENABLED?: string;
  readonly VITE_CINATOKEN_STAGING_ORIGIN?: string;
  readonly VITE_CINATOKEN_ACCOUNT_ENABLED?: string;
  // Content address of the packaged Shop snapshot, empty for instances without Shop.
  readonly SHOP_LOCALES: Readonly<Record<'en' | 'zh-TW', string>>;
  readonly SHOP_REVISION: string;
  readonly VITE_SHOP_PRODUCTS_ENABLED?: string;
  readonly VITE_SHOP_BUYER_ENABLED?: string;
  readonly VITE_SHOP_STORE_LINKS?: string;
  readonly SHOP_INTEGRITY: Readonly<Record<string, string>>;

  // Override the local backend host used by Vite dev, e.g. "localhost:9000".
  readonly VITE_BACKEND_HOST?: string;

  // Set to "true" to enable Cloudflare Access authentication mode.
  // In this mode, password-based login/signup is disabled and the app authenticates
  // via the CF Access JWT that Access injects into requests before they reach the server.
  readonly VITE_CF_ACCESS_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

type CinaSeekDesktopMenuId = 'file' | 'edit' | 'view' | 'help';

interface CinaSeekDesktopMenuAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CinaSeekDesktopBridge {
  openMenu(menuId: CinaSeekDesktopMenuId, anchor: CinaSeekDesktopMenuAnchor, locale: 'en' | 'zh-CN' | 'zh-TW'): void;
  setTheme(theme: 'light' | 'dark'): void;
}

interface Window {
  readonly cinaseekDesktop?: CinaSeekDesktopBridge;
}

// Stub declarations for Cloudflare Workers types used by the shared package.
// The frontend compiles @gadgets/workshop-shared source via path aliases, so it needs
// minimal type stubs for server-side types that appear in the shared interfaces.

declare module "cloudflare:workers" {
  export class WorkerEntrypoint<Env = unknown, Props = unknown> {}
  export class DurableObject<Env = unknown, Props = unknown> {}
  export class RpcTarget {}
  export type RpcStub<T> = T;
}

declare type Fetcher<T = unknown> = import('capnweb').RpcStub<T>;
declare interface DurableObjectClass<T = unknown> {}
