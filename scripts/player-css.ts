import { readFileSync } from 'node:fs';

export const playerCss = ['content/player.css', 'shared/speed-control.css']
  .map(path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')).join('\n');
