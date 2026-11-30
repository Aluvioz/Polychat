import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uri = pathToFileURL(path.resolve(__dirname, '../public/prototipos/issue-94/index.html')).href;
const output = process.env.UX_EVIDENCE_DIR || path.resolve(__dirname, '../qa-evidence');
fs.mkdirSync(output, {recursive:true});
(async () => {
  const browser = await chromium.launch({headless:true, ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const results=[];
  try {
    for (const width of [280,320,390,768,1280]) {
      const page=await browser.newPage({viewport:{width,height:780}});
      const errors=[],external=[];
      page.on('pageerror', e=>errors.push(e.message));
      page.on('console', m=>{if(m.type()==='error')errors.push(m.text())});
      page.on('request', r=>{if(/^https?:/i.test(r.url()))external.push(r.url())});
      await page.goto(uri);
      const visible = sel => page.locator(sel).filter({visible:true});
      const go=async id=>{
        await visible('[data-go="'+id+'"]').first().click();
        const h=visible('[data-screen="'+id+'"] h1');
        await h.waitFor();
        await page.waitForFunction(()=>document.getElementById('screen-announcement').textContent.startsWith('Tela: '));
        assert.equal(await h.evaluate(e=>document.activeElement===e),true,'foco '+id);
        assert.equal(await page.locator('#screen-announcement').textContent(),'Tela: '+await h.textContent());
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true,'overflow '+id+' '+width);
      };
      const action=async id=>visible('[data-action="'+id+'"]').first().click();
      const checkFeedback=async ()=>{
        const overlaps=await page.locator('#feedback').evaluate(e=>{
          const r=e.getBoundingClientRect();
          return [...document.querySelectorAll('button,input,textarea')].filter(b=>{
            if(!b.getClientRects().length)return false;
            const q=b.getBoundingClientRect();
            return Math.min(r.right,q.right)-Math.max(r.left,q.left)>1 && Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>1;
          }).map(b=>b.textContent);
        });
        assert.deepEqual(overlaps,[],'feedback sobreposto');
        assert.equal(await page.locator('#feedback').evaluate(e=>getComputedStyle(e).position),'static');
      };
      await go('u-login'); await action('bad-login'); await checkFeedback();
      await go('u-monitor');await go('u-conversations');await go('u-contacts');
      await page.locator('#contact-search').fill('Rafael');
      assert.equal(await visible('#contacts-list li').count(),1);
      await page.locator('#contact-search').fill('zzzzz');assert.equal(await page.locator('#contacts-empty').isVisible(),true);
      await page.locator('#contact-search').fill('Rafael');await go('u-chat');
      const msg=page.locator('#chat-messages .bubble');
      const initial=await msg.count();
      await page.locator('#message-text').fill('Teste fictício');await visible('#message-form button[type=submit]').click();
      assert.equal(await msg.count(),initial+1);await checkFeedback();
      await action('fail-message');assert.equal(await msg.count(),initial+2);
      const failed=page.locator('#chat-messages .failed');assert.equal(await failed.count(),1);
      await action('fail-message');assert.equal(await msg.count(),initial+2);
      await action('retry-message');assert.equal(await msg.count(),initial+2);assert.equal(await failed.count(),0);
      assert.match(await msg.last().textContent(),/Nova tentativa simulada/);await checkFeedback();
      if(width===320||width===390)await page.screenshot({path:path.join(output,'retry-'+width+'.png'),fullPage:true});
      await action('retry-message');assert.equal(await msg.count(),initial+2);
      await action('access-denied');await checkFeedback();
      await go('u-attach');
      for(const id of ['attach-valid','attach-invalid','attach-over-limit','attach-too-many','attach-protected','attach-error','attach-retry','attach-blocked','attach-scanner-offline']){await action(id);await checkFeedback()}
      await go('u-chat');await go('u-conversations');await action('offline');await go('u-chat');
      await page.locator('#message-text').fill('Offline fictício');await visible('#message-form button[type=submit]').click();
      assert.equal(await failed.count(),1);await action('retry-message');assert.equal(await failed.count(),1);
      await go('u-conversations');await action('offline');await go('u-chat');await action('retry-message');assert.equal(await failed.count(),0);
      await go('u-conversations');await go('u-empty');await go('u-contacts');await go('u-conversations');await go('u-session');await go('u-login');
      await go('start');await go('t-login');await go('t-dashboard');await go('t-users');
      const disable=visible('[data-confirm^="Desativar"]');const buttonSize=await disable.boundingBox();
      assert.ok(buttonSize.width>=65&&buttonSize.height<=80,'botão comprimido '+JSON.stringify(buttonSize));
      assert.equal(await page.locator('.table-wrap').evaluate(e=>e.scrollWidth<=e.clientWidth),true,'overflow tabela');
      if(width===320)await page.screenshot({path:path.join(output,'ti-users-320.png'),fullPage:true});
      await page.locator('#ti-user-search').fill('zzzzz');assert.equal(await page.locator('#ti-users-empty').isVisible(),true);
      await page.locator('#ti-user-search').fill('marina');assert.equal(await visible('[data-screen="t-users"] tbody tr').count(),1);
      await disable.click();assert.equal(await page.locator('dialog').isVisible(),true);
      await page.keyboard.press('Escape');await page.waitForFunction(()=>document.activeElement?.dataset.confirm?.startsWith('Desativar'));assert.equal(await page.locator('dialog').isVisible(),false);
      await disable.click();await page.locator('#accept-dialog').click();await checkFeedback();
      await page.locator('#ti-user-search').fill('');await action('reset-user');await checkFeedback();await action('create-user');await checkFeedback();
      await go('t-groups');await action('add-member');await action('create-group');
      await go('t-consult');for(const id of ['view-chat','export-chat','edit-message']){await action(id);await checkFeedback()}
      await go('t-alerts');
      const a=await visible('[data-action="review-alert"]').boundingBox(),b=await visible('[data-confirm^="Encerrar"]').boundingBox();
      assert.ok(b.x-(a.x+a.width)>=9||b.y-(a.y+a.height)>=9,'espaçamento alertas');await action('review-alert');await checkFeedback();
      await go('t-audit');await go('t-settings');await action('terms');await checkFeedback();
      assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
      results.push({width,status:'PASS',buttonSize,errors,external});
      console.log('PASS',width);
      await page.close();
    }
  } finally {
    fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({browser:browser.version(),results},null,2));
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
