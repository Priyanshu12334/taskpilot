const emitToast = (type, message) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('taskpilot-toast', {
    detail: { id: `${Date.now()}-${Math.random()}`, type, message },
  }));
};

export const toast = {
  error: (message) => emitToast('error', message),
  success: (message) => emitToast('success', message),
};
