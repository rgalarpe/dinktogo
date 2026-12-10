import { useEffect, type RefObject } from 'react';

/**
 * Synchronizes native CSS `:user-invalid` with `aria-invalid`, dynamic
 * `aria-describedby` linking, and a single polite live region announcer
 * (per Modern Web Guidance `accessible-error-announcement` & `validate-input-after-interaction`).
 */
export function useFormAriaSync(formRef: RefObject<HTMLFormElement | null>): void {
  useEffect(() => {
    const form = formRef.current;
    if (!form) {
      return;
    }

    const announcer = document.createElement('div');
    announcer.setAttribute('aria-live', 'polite');
    announcer.className = 'sr-only';
    document.body.append(announcer);

    const flagged = new WeakSet<Element>();
    const announced = new WeakSet<Element>();
    let announceTimer: number | undefined;
    let announcedField: Element | null = null;

    const linkError = (el: HTMLElement, shown: boolean) => {
      const errorId = el.dataset.error;
      if (!errorId) {
        return;
      }
      const ids = (el.getAttribute('aria-describedby') ?? '')
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) {
        ids.push(errorId);
      }
      if (ids.length > 0) {
        el.setAttribute('aria-describedby', ids.join(' '));
      } else {
        el.removeAttribute('aria-describedby');
      }
    };

    const announceError = (el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => {
      const errorId = el.dataset.error;
      if (!errorId) {
        return;
      }
      const errorNode = document.getElementById(errorId);
      if (!errorNode) {
        return;
      }
      const labelText = el.labels?.[0]?.textContent?.replace('*', '').trim() ?? '';
      const prefix = labelText ? `${labelText}: ` : '';
      window.clearTimeout(announceTimer);
      announcer.textContent = '';
      announcedField = el;
      announceTimer = window.setTimeout(() => {
        announcer.textContent = `${prefix}${errorNode.textContent?.trim() ?? ''}`;
      }, 450);
    };

    const matchesUserInvalid = (el: Element): boolean => {
      try {
        return el.matches(':user-invalid');
      } catch {
        return false;
      }
    };

    const syncField = (target: EventTarget | null, announce = false) => {
      if (
        !(target instanceof HTMLInputElement) &&
        !(target instanceof HTMLSelectElement) &&
        !(target instanceof HTMLTextAreaElement)
      ) {
        return;
      }

      const invalid = matchesUserInvalid(target);
      if (invalid) {
        if (announce && !announced.has(target)) {
          announceError(target);
          announced.add(target);
        }
        target.setAttribute('aria-invalid', 'true');
        linkError(target, true);
        flagged.add(target);
      } else if (flagged.has(target) || target.getAttribute('aria-invalid') !== 'true') {
        target.setAttribute('aria-invalid', 'false');
        linkError(target, false);
        flagged.delete(target);
        announced.delete(target);
        if (announcedField === target) {
          window.clearTimeout(announceTimer);
          announcer.textContent = '';
        }
      }
    };

    form.querySelectorAll('input, select, textarea').forEach((el) => {
      if (!el.hasAttribute('aria-invalid')) {
        el.setAttribute('aria-invalid', 'false');
      }
    });

    const onBlur = (e: FocusEvent) => syncField(e.target, true);
    const onInput = (e: Event) => {
      if (e.target instanceof Element && e.target.hasAttribute('aria-invalid')) {
        syncField(e.target, false);
      }
    };
    const onChange = (e: Event) => syncField(e.target, true);
    const onInvalid = (e: Event) => {
      if (e.target instanceof Element) {
        announced.add(e.target);
        syncField(e.target, false);
      }
    };

    form.addEventListener('blur', onBlur, true);
    form.addEventListener('input', onInput);
    form.addEventListener('change', onChange, true);
    form.addEventListener('invalid', onInvalid, true);

    return () => {
      window.clearTimeout(announceTimer);
      announcer.remove();
      form.removeEventListener('blur', onBlur, true);
      form.removeEventListener('input', onInput);
      form.removeEventListener('change', onChange, true);
      form.removeEventListener('invalid', onInvalid, true);
    };
  }, [formRef]);
}
