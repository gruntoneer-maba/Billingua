// Phone-sized pass over the main screens. Usage: node tests/e2e/phone.mjs [url] [outdir]
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright'); // the globally installed Playwright

const URL = process.argv[2] ?? 'http://localhost:4173/';
const OUT = process.argv[3] ?? './shots/';
const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e}`));
await page.goto(`${URL}#create`);
await page.waitForTimeout(500);
await page.click('text=Try an example');
await page.click('.sample >> nth=2');
await page.waitForTimeout(500);
await page.screenshot({ path: `${OUT}m-1-edit.png` });
await page.click('#g-items summary');
await page.locator('#g-items').scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}m-2-items.png` });
await page.click('.panebar button:has-text("Preview")');
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}m-3-preview.png` });
await page.goto(`${URL}#open`);
await page.waitForTimeout(300);
await page.click('text=German XRechnung');
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}m-4-open.png` });
await page.goto(`${URL}#guide`);
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}m-5-guide.png` });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
console.log('horizontal overflow on guide:', overflow);
console.log('errors:', JSON.stringify(errors.slice(0, 20)));
await b.close();
