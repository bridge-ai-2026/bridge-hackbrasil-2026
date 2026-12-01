// Run in a new, unsigned browser context. Optional tooling is documented in README.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createDemoServer } from '../server.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
let local;
let target = process.argv[2];
if (!target) {
  local = createDemoServer();
  await new Promise(resolve => local.listen(0, '127.0.0.1', resolve));
  target = 'http://127.0.0.1:' + local.address().port + '/';
}
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    headless: true
  });
  const results = [];
  for (const viewport of [{width:1440, height:960}, {width:390, height:844}]) {
    const context = await browser.newContext({viewport, acceptDownloads:true});
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    const external = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', request => {
      if (request.url().startsWith('http') && new URL(request.url()).origin !== new URL(target).origin) {
        external.push(new URL(request.url()).origin);
      }
    });
    const response = await page.goto(target);
    assert.equal(response.status(), 200);
    await page.getByRole('button',{name:'Importar turma sintética'}).click();
    const item = page.locator('[data-case="CASO-001"]');
    await item.waitFor();
    await item.click();
    assert.match(await page.locator('#case-panel').innerText(), /prioridade alta/i);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    assert.ok(await fits(), 'horizontal overflow in triage');
    if (process.env.QA_OUTPUT_DIR) {
      await mkdir(process.env.QA_OUTPUT_DIR, {recursive:true});
      await page.screenshot({path:join(process.env.QA_OUTPUT_DIR, 'triagem-' + viewport.width + '.png'), fullPage:true});
    }
    const reviewer=page.locator('#reviewer, #reviewer-id, #reviewer-select, select[name="reviewer"]');
    if(await reviewer.count() && !(await reviewer.first().inputValue())) await reviewer.first().selectOption({index:1});
    for (const action of ['approve','assign','offer','return','close']) {
      await page.locator('[data-action="' + action + '"]').click();
    }
    await page.locator('[data-tab="history"]').click();
    const download = page.waitForEvent('download');
    await page.locator('#export').click();
    const bytes = await readFile(await (await download).path(), 'utf8');
    const entries = JSON.parse(bytes).filter(entry => entry.caseId === 'CASO-001');
    assert.deepEqual(entries.map(x=>x.type), ['import','approve','assign','offer','return','close']);
    assert.ok(await fits(), 'horizontal overflow after closure');
    await page.reload();
    await item.click();
    assert.match(await page.locator('#case-panel').innerText(), /encerrado/i);
    await page.locator('[data-case="CASO-002"]').click();
    if(await reviewer.count() && !(await reviewer.first().inputValue())) await reviewer.first().selectOption({index:1});
    await page.locator('[data-action="refuse"]').click();
    assert.match(await page.locator('#case-panel').innerText(), /recusado/i);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    results.push({width:viewport.width, height:viewport.height, status:response.status(), approvedCase:'CASO-001', refusedCase:'CASO-002', auditEvents:entries.length, reload:true, overflow:false, errors, external});
    await context.close();
  }
  console.log(JSON.stringify({target, unauthenticated:true, results}, null, 2));
} finally {
  if(browser) await browser.close();
  if(local) await new Promise(resolve=>local.close(resolve));
}
