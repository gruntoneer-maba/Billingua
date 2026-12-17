import { DOMParser } from '@xmldom/xmldom';

// The app uses the browser's DOMParser; tests run in Node with xmldom.
if (typeof (globalThis as { DOMParser?: unknown }).DOMParser === 'undefined') {
  (globalThis as { DOMParser?: unknown }).DOMParser = DOMParser;
}
