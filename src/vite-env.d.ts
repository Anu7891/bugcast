/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "off" in static deployments (GitHub Pages), where the Node + Chrome scanner can't run. */
  readonly VITE_SCANNER?: string;
  /** "owner/repo", set by the deploy workflow for links back to the source. */
  readonly VITE_REPO?: string;
}
