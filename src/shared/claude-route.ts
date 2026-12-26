export const READ_ACTION = 'button[data-testid="action-bar-read-aloud"], button[data-testid="epitaxy-read-aloud"]';

export function nativeState(button: HTMLButtonElement) {
  const state = button.dataset.state;
  if (state === 'paused' || state === 'playing') return state;
  if (button.dataset.testid !== 'epitaxy-read-aloud') return 'unknown';
  const label = button.getAttribute('aria-label')?.trim().toLowerCase();
  // Match only unambiguous actions on Code's native Read Aloud button.
  if (label && ['pause','pausar','pausa','mettre en pause','anhalten','пауза','暂停','暫停','一時停止','일시중지','일시 중지','إيقاف مؤقت'].includes(label)) return 'playing';
  if (label && ['resume','reanudar','retomar','reprendre','fortsetzen','riprendi','возобновить','继续','繼續','再開','재개','استئناف'].includes(label)) return 'paused';
  return 'unknown';
}

/** Keep audio ownership and floating UI on chat surfaces, including SPA navigation. */
export function isClaudeChatRoute(path = location.pathname, hash = location.hash): boolean {
  return !/^#\/?settings(?:[/?]|$)/i.test(hash) && (path === '/' || path === '/new' || /^\/code\/session_[\w-]+\/?$/.test(path) || /^\/chat\/[^/]+\/?$/.test(path));
}
