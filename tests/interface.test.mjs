import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

async function localSite(t,width){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height:812},hasTouch:true,offline:true,reducedMotion:'reduce'});
  const errors=[],requests=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.isNavigationRequest())requests.push(r.url())});
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    const path=decodeURIComponent(url.pathname).slice(1);
    if(url.origin!=='http://study.test'||!['','index.html','微电子器件物理/','论文写作与学术规范/'].includes(path))return route.abort();
    return route.fulfill({path:path==='index.html'?path:path+'index.html'});
  });
  await page.goto('http://study.test/');
  t.after(()=>{
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,[]);
  });
  return page;
}
const action=(page,key)=>page.locator('[data-action="'+key+'"]:visible').first().click();
async function open(page,key,i){
  await page.click('[data-open="'+key+'"]');
  await page.locator('.destinations a').nth(i).click();
}

test('窄屏首页、离线封面、搜索、快捷入口与学习记录',async t=>{
  const page=await localSite(t,320);
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
  assert.deepEqual(await page.locator('.cover img').evaluateAll(images=>images.map(img=>img.naturalWidth>0)),[true,true]);
  await page.click('#search');
  await page.fill('#lookup','原卷');
  await page.click('#matches a');
  assert.equal(await page.locator('.original').count(),2);
  await page.click('.home');
  await open(page,'top',0);
  await page.click('[data-unit=C1]');
  await action(page,'flag');
  await page.click('.home');
  await open(page,'history',0);
  assert.match(await page.locator('.records').innerText(),/原子结构/);
  await action(page,'record');
  await page.reload();
  await page.locator('.flagged').waitFor();
  await page.click('.home');
  await open(page,'review',0);
  await page.getByText('还没有错题',{exact:true}).waitFor();
  await page.click('.home');
  await open(page,'exam',1);
  assert.equal(await page.locator('#sheet .cell').count(),35);
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
});

test('奶龙可以拖动、记住位置、键盘移动和收起，互动不请求网络',async t=>{
  const page=await localSite(t,1380);
  const pet=page.getByRole('button',{name:/^奶龙，点按互动/}),menu=page.locator('#pet-menu');
  const sitting=pet.locator('use[href="#nailong"]'),sleeping=pet.locator('use[href="#mascot"]');
  const start=await pet.boundingBox();
  assert.ok(await sleeping.isVisible()&&await sitting.isHidden());
  await page.mouse.move(start.x+20,start.y+20);
  await page.mouse.down();
  await page.mouse.move(230,260,{steps:6});
  assert.ok(await sitting.isVisible()&&await sleeping.isHidden());
  await page.mouse.up();
  assert.ok(await menu.isHidden());
  const end=await pet.boundingBox();
  assert.ok(Math.abs(end.x-210)<2&&Math.abs(end.y-240)<2);
  await page.reload();
  assert.deepEqual(await pet.boundingBox(),end);
  await pet.press('ArrowLeft');
  assert.equal((await pet.boundingBox()).x,end.x-20);
  await page.setViewportSize({width:320,height:568});
  await pet.tap();
  assert.ok(await sitting.isVisible()&&await sleeping.isHidden());
  assert.match(await page.locator('#pet-line').innerText(),/^我是奶龙/);
  const popup=await page.locator('#pet-pop').boundingBox();
  assert.ok(popup.x>=0&&popup.x+popup.width<=320&&popup.y>=0&&popup.y+popup.height<=568);
  await page.tap('[data-pet=reset]');
  await pet.tap();
  await page.getByRole('button',{name:'收起奶龙'}).tap();
  await page.reload();
  await page.locator('.mini .paw').waitFor();
  await page.getByRole('button',{name:'唤醒奶龙'}).tap();
  await pet.press('Escape');
  assert.ok(await menu.isHidden());
  assert.ok(await sleeping.isVisible()&&await sitting.isHidden());
});

test('答题奖励、喂食、安静模式和小屏答题栏停靠',async t=>{
  const page=await localSite(t,375);
  await page.click('.writing');
  await page.click('[data-unit=FW]');
  const pet=page.locator('#pet'),feed=page.locator('[data-pet=feed]');
  await page.locator('#companion.docked').waitFor();
  await pet.click();
  await feed.click();
  assert.match(await feed.innerText(),/0/);
  await pet.click();
  await page.locator('.option').nth(1).click();
  await action(page,'submit');
  await page.locator('#pet-line').waitFor();
  assert.ok(await pet.locator('.sitting').isVisible());
  assert.ok(await page.evaluate(()=>{
    const slot=document.querySelector('.mobileBar .pet-slot').getBoundingClientRect();
    const pet=document.querySelector('#pet').getBoundingClientRect();
    return Math.abs(slot.left-pet.left)<2&&Math.abs(slot.top-pet.top)<2;
  }));
  await pet.click();
  assert.match(await feed.innerText(),/1/);
  await page.click('[data-pet=quiet]');
  await page.reload();
  await action(page,'next');
  await page.locator('.option').first().click();
  await action(page,'submit');
  assert.ok(await page.locator('#pet-pop').isHidden());
  assert.deepEqual(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('final-exam.companion.v1')))),['mini','quiet']);
});
