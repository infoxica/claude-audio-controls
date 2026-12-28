import { isClaudeChatRoute } from './claude-route';
export function floatingVisibility(hidden: boolean, mode: 'idle-only' | 'all', session: boolean, expanded: boolean) {
  const visible = !hidden || (mode === 'idle-only' && session);
  return { player: visible && expanded, launcher: visible && !expanded };
}

export function isPlayerPage(url: Pick<Location, 'pathname' | 'hash'>): boolean {
  return isClaudeChatRoute(url.pathname, url.hash);
}
