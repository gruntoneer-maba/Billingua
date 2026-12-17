import { useEffect, useState } from 'preact/hooks';
import { Create } from './ui/Create';
import { Guide } from './ui/Guide';
import { Library } from './ui/Library';
import { Open } from './ui/Open';
import { setUiLang, T, UI_LANGS, uiLang, type UiLang } from './i18n';

const ROUTES = ['create', 'open', 'library', 'guide'] as const;
type Route = (typeof ROUTES)[number];
const LABELS = (): Record<Route, string> => ({ create: T('Create'), open: T('Open & check'), library: T('Library'), guide: T('Guide') });

const current = (): Route => {
  const h = location.hash.replace(/^#\/?/, '') as Route;
  return ROUTES.includes(h) ? h : localStorage.getItem('billingua.draft.v1') ? 'create' : 'guide';
};

export function App() {
  const [route, setRoute] = useState<Route>(current);
  const [lang, setLang] = useState<UiLang>(uiLang());
  const pick = async (l: UiLang) => {
    await setUiLang(l, true);
    setLang(l);
  };
  useEffect(() => {
    const on = () => setRoute(current());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    document.title = `${LABELS()[route]} · Billingua`;
    window.scrollTo(0, 0);
  }, [route, lang]);
  const go = (r: string) => {
    location.hash = r;
  };
  return (
    <>
      <header class="top">
        <a class="brand" href="#guide" aria-label={T('Billingua home')}>
          <img src="./icon.svg" alt="" width="28" height="28" />
          <span>Billingua</span>
        </a>
        <nav aria-label={T('Main')}>
          {ROUTES.map((r) => (
            <a href={`#${r}`} class={r === route ? 'on' : ''} aria-current={r === route ? 'page' : undefined}>
              {LABELS()[r]}
            </a>
          ))}
        </nav>
        <span class="private" title={T('Billingua has no server. Everything stays in this browser.')}>
          🔒 {T('Stays on your device')}
        </span>
        <select class="uilang" value={lang} aria-label={T('Language')} onChange={(e) => void pick((e.target as HTMLSelectElement).value as UiLang)}>
          {UI_LANGS.map((l) => (
            <option value={l.code}>{l.name}</option>
          ))}
        </select>
      </header>
      <main id="main" key={lang}>
        {route === 'create' && <Create />}
        {route === 'open' && <Open go={go} />}
        {route === 'library' && <Library go={go} />}
        {route === 'guide' && <Guide go={go} />}
      </main>
    </>
  );
}
