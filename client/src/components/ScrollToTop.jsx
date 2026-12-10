import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

export default function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useLayoutEffect(() => {
    if (hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.querySelectorAll('main').forEach((el) => {
      if (el.scrollTop !== 0 || el.scrollLeft !== 0) {
        el.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
    });
  }, [pathname, hash]);

  return null;
}
