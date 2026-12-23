/// <reference types="vite/client" />

declare module "*.css";
declare module "virtual:memoir-reader" {
  export const reader: { js: string; css: string };
}
