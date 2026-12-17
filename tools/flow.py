import asyncio, json, os
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'
OUT = '/home/claude/shots/'


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1366, 'height': 900}, accept_downloads=True)
        page = await ctx.new_page()
        errors = []
        page.on('console', lambda m: errors.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        await page.goto(URL + '#create')
        await page.wait_for_timeout(500)
        await page.click('text=Try an example')
        await page.click('.sample >> nth=0')
        await page.wait_for_timeout(700)
        stamp = await page.inner_text('.paper .stamp')
        print('stamp after sample:', stamp.replace('\n', ' | '))
        await page.screenshot(path=OUT + 'flow-1-sample.png')
        # Download Factur-X PDF
        async with page.expect_download() as dl:
            await page.click('text=Download PDF e-invoice')
        d = await dl.value
        await d.save_as(OUT + 'dl/' + d.suggested_filename)
        print('downloaded', d.suggested_filename)
        await page.wait_for_timeout(400)
        # Switch to Peppol and download XML
        await page.click('#g-format summary')
        await page.click('.fmt:has-text("Peppol BIS Billing 3.0") input')
        await page.wait_for_timeout(300)
        stamp = await page.inner_text('.paper .stamp')
        print('stamp as peppol:', stamp.replace('\n', ' | '))
        async with page.expect_download() as dl:
            await page.click('text=Download XML')
        d = await dl.value
        await d.save_as(OUT + 'dl/' + d.suggested_filename)
        print('downloaded', d.suggested_filename)
        # XRechnung UBL
        await page.click('.fmt:has-text("XRechnung 3.0 (UBL)") input')
        await page.wait_for_timeout(300)
        stamp = await page.inner_text('.paper .stamp')
        print('stamp as xrechnung:', stamp.replace('\n', ' | '))
        issues = await page.locator('.checks .issues li').all_inner_texts()
        print('xrechnung issues:', json.dumps(issues[:6]))
        await page.screenshot(path=OUT + 'flow-2-xr.png')
        # Library
        await page.goto(URL + '#library')
        await page.wait_for_timeout(400)
        rows = await page.locator('.entry').all_inner_texts()
        print('library rows:', json.dumps(rows))
        # Open the PDF we made
        await page.goto(URL + '#open')
        await page.wait_for_timeout(300)
        pdfs = [f for f in os.listdir(OUT + 'dl') if f.endswith('.pdf')]
        await page.set_input_files('input[type=file]', OUT + 'dl/' + pdfs[0])
        await page.wait_for_timeout(1500)
        print('opened header:', (await page.inner_text('.doc-hd')).replace('\n', ' | '))
        await page.screenshot(path=OUT + 'flow-3-open.png')
        await page.click('text=Checks (')
        await page.wait_for_timeout(200)
        print('checks:', (await page.inner_text('.doc-main')).replace('\n', ' | ')[:400])
        await page.click('.doc-main .seg button:has-text("XML")')
        await page.wait_for_timeout(200)
        await page.screenshot(path=OUT + 'flow-4-xml.png')
        # blank invoice export -> dialog
        await page.goto(URL + '#create')
        await page.wait_for_timeout(300)
        await page.click('text=New invoice')
        await page.wait_for_timeout(300)
        if await page.locator('dialog[open]').count():
            await page.click('dialog[open] >> text=Discard it')
        await page.wait_for_timeout(300)
        await page.click('text=Download PDF e-invoice')
        await page.wait_for_timeout(400)
        print('dialog:', (await page.inner_text('dialog[open]')).replace('\n', ' | ')[:300])
        await page.screenshot(path=OUT + 'flow-5-dialog.png')
        await page.click('dialog[open] >> text=Show what to fix')
        await page.wait_for_timeout(900)
        await page.screenshot(path=OUT + 'flow-6-fix.png')
        print('errors:', json.dumps(errors[:20]))
        await b.close()


asyncio.run(main())
