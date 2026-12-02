import { useEffect } from 'react';

const FADE_OUT_DURATION_MS = 300;

export default function AppLoader({ isLoading, immediate = false, onComplete }) {
  useEffect(() => {
    if (isLoading) return;

    const loader = document.getElementById('initial-app-loader') || document.getElementById('boot-loader');
    if (!loader) {
      onComplete();
      return;
    }

    if (immediate) {
      loader.remove();
      onComplete();
      return;
    }

    if (loader.dataset.fadeStarted === 'true') return;

    loader.dataset.fadeStarted = 'true';
    loader.setAttribute('aria-hidden', 'true');
    loader.classList.add('is-hiding');
    const timeoutId = window.setTimeout(() => {
      loader.remove();
      onComplete();
    }, FADE_OUT_DURATION_MS);

    return () => window.clearTimeout(timeoutId);
  }, [isLoading, immediate, onComplete]);

  return null;
}
