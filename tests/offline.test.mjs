import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

test('离线原卷、分值、抽题去重、错题重练和刷新恢复', async t => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const page = await browser.newPage({offline:true, viewport:{width:375,height:812}});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  const url = 'http://localhost:3000/course/index.html';
  await page.route(url, route=>route.fulfill({path:'论文写作与学术规范/index.html'}));
  await page.goto(url);
  assert.deepEqual(errors,[]);
  assert.equal(await page.locator('[data-action=pack], #pack').count(),0);
  assert.equal(await page.locator('.original').count(),2);
  assert.deepEqual(await page.evaluate(()=>[
    bank.length, papers.length, byId.size, mockPool.length,
    papers.filter(q=>q.pending).length,
    ...['FW','FE'].flatMap(k=>{
      const run = newRun(k,idsOf(k));
      return [run.ids.length,tally(run).total];
    }),
    papers.every((q,i)=>q.id===(i<50?'FW-':'FE-')+String(i<50?i+1:i-49).padStart(2,'0')
      && q.answer && validPick(q,q.answer) && q.why && q.review
      && Boolean(q.fresh)===!(q.match||q.repeat)),
    Array.from({length:100},draw).every(ids=>ids.length===35 &&
      new Set(ids).size===35 && validRun(newRun('exam',ids),'exam') &&
      tally(newRun('exam',ids)).total===60 &&
      ids.every(id=>!byId.get(id).basis||byId.get(id).fresh))
  ]),[141,102,243,225,18,50,100,52,68,true,true]);
  const action = a=>page.locator('[data-action='+a+']').first().click();
  await action('paper');
  await page.locator('.option').first().click();
  await action('submit');
  await action('next');
  await action('flag');
  await page.reload();
  await page.click('[data-unit=FW]');
  assert.equal(await page.locator('.flagged').count(),1);
  await action('review');
  await action('train');
  await page.locator('.option').nth(1).click();
  await action('submit');
  await action('review');
  assert.equal(await page.locator('.entry .meta .win').count(),1);
  assert.deepEqual(errors,[]);
});
