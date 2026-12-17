import { useEffect, useState } from 'preact/hooks';
import { Create } from './ui/Create';
import { Guide } from './ui/Guide';
import { Library } from './ui/Library';
import { Open } from './ui/Open';

const ROUTES = ['create', 'open', 'library', 'guide'] as const;
type Route = (typeof ROUTES)[number];
const LABELS: Record<Route, string> = { create: 'Create', open: 'Open & check', library: 'Library', guide: 'Guide' };

const current = (): Route => {
  const h = location.hash.replace(/^#\/?/, '') as Route;
  return ROUTES.includes(h) ? h : localStorage.getItem('billingua.draft.v1') ? 'create' : 'guide';
};

export function App() {
  const [route, setRoute] = useState<Route>(current);
  useEffect(() => {
    const on = () => setRoute(current());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    document.title = `${LABELS[route]} · Billingua`;
    window.scrollTo(0, 0);
  }, [route]);
  const go = (r: string) => {
    location.hash = r;
  };
  return (
    <>
      <header class="top">
        <a class="brand" href="#guide" aria-label="Billingua home">
          <img src="./icon.svg" alt="" width="28" height="28" />
          <span>Billingua</span>
        </a>
        <nav aria-label="Main">
          {ROUTES.map((r) => (
            <a href={`#${r}`} class={r === route ? 'on' : ''} aria-current={r === route ? 'page' : undefined}>
              {LABELS[r]}
            </a>
          ))}
        </nav>
        <span class="private" title="Billingua has no server. Everything stays in this browser.">
          🔒 Stays on your device
        </span>
      </header>
      <main id="main">
        {route === 'create' && <Create />}
        {route === 'open' && <Open go={go} />}
        {route === 'library' && <Library go={go} />}
        {route === 'guide' && <Guide go={go} />}
      </main>
    </>
  );
}
