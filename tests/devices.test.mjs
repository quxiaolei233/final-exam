import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

async function setup(t,width=375){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({offline:true,viewport:{width,height:812}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7000);
  t.after(()=>assert.deepEqual(errors,[]));
  await page.route('**/*',route=>{
    const name=decodeURIComponent(new URL(route.request().url()).pathname).slice(1);
    if(!name||name==='index.html')return route.fulfill({path:'index.html'});
    if(['微电子器件物理/','论文写作与学术规范/'].includes(name))return route.fulfill({path:name+'index.html'});
    return route.abort();
  });
  await page.goto('http://study.test/');
  await page.click('.devices');
  return page;
}
const click=(p,action)=>p.locator('[data-action="'+action+'"]:visible').first().click();

test('全库覆盖、原题分值、作图、联题、选择题映射及随机卷',async t=>{
  const p=await setup(t,320);
  assert.equal(await p.locator('[data-unit]').count(),26);
  await click(p,'finals');
  assert.equal(await p.locator('[data-unit]').count(),16);
  const stats=await p.evaluate(async ()=>{
    const ids=Object.keys(paperNames).flatMap(idsOf);
    const dom=document.createElement('div');
    dom.innerHTML=bank.map(q=>q.stem+(q.figure||'')).join('');
    await Promise.all([...dom.querySelectorAll('img')].map(i=>i.decode()));
    const runs=Object.fromEntries(Object.keys(paperNames).map(k=>{
      const run=newRun(k,idsOf(k));
      for(const id of run.ids){
        const q=byId.get(id);
        run.picks[id]=written(q)?{text:'',mark:'hit'}:q.answer;
        grade(run,id);
      }
      run.finished=true;
      return [k,run];
    }));
    return [
      bank.length,byId.size,ids.length,new Set(ids).size,new Set(ids.map(id=>id.split('-')[0])).size,
      ...scoreKinds.map(kind=>bank.filter(q=>q.kind===kind).length),
      dom.querySelectorAll('img').length,dom.querySelectorAll('.plots svg').length,
      ...['platform','analysis','issue','why','solution'].map(key=>bank.filter(q=>q[key]).length),
      Object.keys(shared).every(id=>stemFor(byId.get(id)).includes('共用题干')),
      mockPool.every(q=>!!q.answer&&validPick(q,q.answer)),
      Object.values(readProgress({mistakes,runs}).runs).every(r=>tally(r).hit===r.ids.length&&tally(r).earned===tally(r).total),
      Array.from({length:100},draw).every(arr=>new Set(arr).size===30&&validRun(newRun('exam',arr),'exam')&&tally(newRun('exam',arr)).total===40),
      byId.get('M76-1').platform,byId.get('M76-1').answer,byId.get('M3-4').answer
    ];
  });
  assert.deepEqual(stats,[196,196,196,196,77,88,40,64,4,67,19,134,6,31,196,196,true,true,true,true,'C','B','ACD']);
  await p.click('[data-unit=X3]');
  await p.click('[data-action=sheet]');
  await p.click('dialog [data-index="2"]');
  assert.equal(await p.locator('#stem .material img').count(),1);
  assert.equal(await p.locator('.option').count(),9);
  for(const key of ['G','A','D'])await p.locator('.option').filter({has:p.locator('input[value='+key+']')}).click();
  await click(p,'submit');
  assert.equal(await p.locator('.feedback.good').count(),1);
  assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
  await click(p,'finals');
  await p.click('[data-unit=Q2]');
  await click(p,'check');
  assert.equal(await p.locator('.plots svg').count(),4);
  await click(p,'hit');
  await click(p,'finish');
  assert.equal(await p.locator('.grade').innerText(),'10 / 10 分');
});

test('自评、刷新、错题订正、分章续做、跨课程切换和备份隔离',async t=>{
  const p=await setup(t);
  await p.click('[data-unit=C1]');
  await click(p,'next');
  await p.locator('.option').nth(2).click();
  await click(p,'submit');
  assert.match(await p.locator('#feedback').innerText(),/明显有误/);
  assert.match(await p.locator('#feedback').innerText(),/平台答案\s*C/);
  await click(p,'chapter');
  await p.click('[data-unit=C2]');
  const input='6*10^21 </textarea><b id="draft">草稿</b>';
  await p.fill('#response',input);
  await p.reload();
  assert.equal(await p.inputValue('#response'),input);
  assert.equal(await p.locator('#draft').count(),0);
  await click(p,'finish');
  assert.equal(await p.locator('#response').count(),1);
  await click(p,'check');
  await p.reload();
  assert.match(await p.locator('#feedback').innerText(),/6×10²¹/);
  await click(p,'miss');
  await click(p,'review');
  assert.equal(await p.locator('.entry').count(),2);
  await click(p,'one');
  await click(p,'check');
  await click(p,'hit');
  await click(p,'review');
  assert.equal(await p.locator('.entry .meta .win').count(),1);
  await click(p,'chapter');
  await p.click('[data-unit=C1]');
  assert.equal(await p.evaluate(()=>runs.C1.index),1);
  await p.click('#save');
  const [download]=await Promise.all([p.waitForEvent('download'),click(p,'exportAll')]);
  await p.click('.home');
  await p.click('.writing');
  assert.equal(await p.locator('.original').count(),2);
  await p.setInputFiles('#file',await download.path());
  await p.getByText('无法导入').waitFor();
  await click(p,'close');
  await p.click('[data-unit=FE]');
  await click(p,'flag');
  await p.click('.home');
  await p.click('.devices');
  assert.equal(await p.locator('#tabs .count').innerText(),'2');
  assert.equal(await p.locator('.flagged').count(),0);
  await p.evaluate(()=>localStorage.removeItem(storeKey));
  await p.reload();
  await p.setInputFiles('#file',await download.path());
  await click(p,'confirm');
  assert.equal(await p.evaluate(()=>runs.C2.picks['M72-1'].text),input);
  assert.equal(await p.locator('#tabs .count').innerText(),'2');
});
