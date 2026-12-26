import { useEffect, useState } from 'react';
import { ChevronDown, CirclePlay } from 'lucide-react';
import './release-ui.css';
import { getReleaseCopy } from './i18n/release-copy';

import { tourCopy } from './i18n/tour';
import { nextCopy } from './i18n/next';

export function QuickStart({ language }: { language: string }) {
  const [dismissed, setDismissed] = useState(true);
  const copy = getReleaseCopy(language);
  useEffect(() => {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) void chrome.storage.local.get('quickStartDismissed').then(result => setDismissed(result.quickStartDismissed === true));
    else setDismissed(localStorage.getItem('quickStartDismissed') === 'true');
  }, []);
  const dismiss = () => {
    setDismissed(true);
    if (typeof chrome !== 'undefined' && chrome.storage?.local) void chrome.storage.local.set({ quickStartDismissed: true });
    else localStorage.setItem('quickStartDismissed', 'true');
  };
  if (dismissed) return null;
  return <aside className="release-ui quick-start">
    <details><summary><span>{copy.quickStart}</span><ChevronDown size={16} aria-hidden="true" /></summary><p>{nextCopy(language).firstPlayHelp}</p><a href="../tour/index.html" target="_blank" rel="noreferrer" className="feature-tour-link"><CirclePlay size={18} aria-hidden="true" />{tourCopy(language).title}</a><button className="btn-outline" onClick={dismiss}>{copy.dismiss}</button></details>
  </aside>;
}
