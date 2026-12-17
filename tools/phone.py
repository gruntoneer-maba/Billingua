import asyncio, json
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'
OUT = '/home/claude/shots/'


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        errors = []
        page.on('console', lambda m: errors.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        await page.goto(URL + '#create')
        await page.wait_for_timeout(500)
        await page.click('text=Try an example')
        await page.click('.sample >> nth=2')
        await page.wait_for_timeout(600)
        await page.screenshot(path=OUT + 'm-1-edit.png')
        await page.click('#g-items summary')
        await page.wait_for_timeout(300)
        await page.locator('#g-items').scroll_into_view_if_needed()
        await page.screenshot(path=OUT + 'm-2-items.png')
        await page.click('.panebar button:has-text("Preview")')
        await page.wait_for_timeout(600)
        await page.screenshot(path=OUT + 'm-3-preview.png')
        await page.goto(URL + '#open')
        await page.wait_for_timeout(300)
        await page.click('text=German XRechnung')
        await page.wait_for_timeout(900)
        await page.screenshot(path=OUT + 'm-4-open.png')
        await page.goto(URL + '#guide')
        await page.wait_for_timeout(500)
        await page.screenshot(path=OUT + 'm-5-guide.png')
        print('errors:', json.dumps(errors[:20]))
        await b.close()


asyncio.run(main())
