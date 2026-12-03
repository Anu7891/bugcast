import type { Push } from '../types';
import { describeElement, isIgnored, visibleText } from '../utils';

const CLICKABLE = 'button, a, [role="button"], input[type="submit"], input[type="button"], label, summary';

/** Records clicks, form changes (values masked) and in-app navigation. */
export function captureInteractions(push: Push): () => void {
  const onClick = (e: MouseEvent) => {
    if (isIgnored(e.target) || !(e.target instanceof Element)) return;
    const el = e.target.closest(CLICKABLE) ?? e.target;
    push({ kind: 'click', selector: describeElement(el), text: visibleText(el) });
  };

  const onChange = (e: Event) => {
    const el = e.target;
    if (isIgnored(el)) return;
    if (el instanceof HTMLSelectElement) {
      push({ kind: 'input', selector: describeElement(el), valueLength: el.value.length, value: el.value });
    } else if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
      push({ kind: 'input', selector: describeElement(el), valueLength: 0, value: el.checked ? 'checked' : 'unchecked' });
    } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      push({ kind: 'input', selector: describeElement(el), valueLength: el.value.length });
    }
  };

  const onNavigate = () => push({ kind: 'navigation', url: window.location.href });

  document.addEventListener('click', onClick, true);
  document.addEventListener('change', onChange, true);
  window.addEventListener('popstate', onNavigate);
  window.addEventListener('hashchange', onNavigate);
  onNavigate();

  return () => {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('change', onChange, true);
    window.removeEventListener('popstate', onNavigate);
    window.removeEventListener('hashchange', onNavigate);
  };
}
