import { render } from 'preact';
import { App } from './app';
import { guessUiLang, setUiLang } from './i18n';
import './styles.css';

void setUiLang(guessUiLang()).finally(() => render(<App />, document.getElementById('app') as HTMLElement));

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* offline support is a bonus; the app works without it */
    });
  });
}
