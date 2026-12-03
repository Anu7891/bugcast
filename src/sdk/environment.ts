import type { EnvironmentInfo } from './types';

export function collectEnvironment(): EnvironmentInfo {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return {
    url: window.location.href,
    userAgent: navigator.userAgent,
    language: navigator.language,
    platform: nav.userAgentData?.platform || navigator.platform || 'unknown',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    online: navigator.onLine,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    screen: { width: window.screen.width, height: window.screen.height },
    devicePixelRatio: window.devicePixelRatio,
  };
}
