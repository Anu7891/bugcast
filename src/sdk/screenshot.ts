import { toJpeg } from 'html-to-image';
import { untracked } from './untracked';
import { IGNORE_ATTR } from './utils';

/** Renders the page (minus the BugCast UI) to a JPEG data URL. Returns undefined if the browser refuses. */
export async function captureScreenshot(): Promise<string | undefined> {
  const bg = getComputedStyle(document.body).backgroundColor;
  try {
    // html-to-image fetches fonts and images to inline them; those aren't the app's requests.
    return await untracked(() =>
      toJpeg(document.body, {
        quality: 0.8,
        pixelRatio: Math.min(window.devicePixelRatio, 2),
        backgroundColor: bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : '#ffffff',
        filter: (node) => !(node instanceof Element && node.hasAttribute(IGNORE_ATTR)),
      }),
    );
  } catch (err) {
    // Cross-origin images or fonts can taint the canvas; the report is still useful without a picture.
    console.debug('[BugCast] screenshot failed', err);
    return undefined;
  }
}
