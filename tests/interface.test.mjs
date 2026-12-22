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

test('流萤可以拖动、记住位置、键盘移动和收起，互动不请求网络',async t=>{
  const page=await localSite(t,1380);
  const pet=page.getByRole('button',{name:/^流萤，点按互动/}),menu=page.locator('#pet-menu');
  const avatar=pet.locator('canvas');
  const motion=()=>avatar.getAttribute('data-motion');
  await page.locator('#firefly-atlas').evaluate(img=>img.decode());
  assert.deepEqual(await avatar.evaluate(c=>[c.width,c.height]),[204,238]);
  const pixels=()=>avatar.evaluate(c=>c.toDataURL());
  const start=await pet.boundingBox();
  assert.equal(await motion(),'idle');
  const initial=await pixels();
  await page.mouse.move(start.x+20,start.y+20);
  await page.mouse.down();
  await page.mouse.move(230,260,{steps:6});
  assert.equal(await motion(),'drag');
  assert.ok(await pet.evaluate(el=>[el,el.querySelector('canvas')].every(node=>{
    const s=getComputedStyle(node);
    return s.outlineStyle==='none'&&s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.boxShadow==='none'&&s.filter==='none';
  })));
  assert.ok(await pixels()!==initial);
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
  assert.equal(await motion(),'greet');
  assert.ok(await pixels()!==initial);
  assert.match(await page.locator('#pet-line').innerText(),/^我是流萤/);
  const popup=await page.locator('#pet-pop').boundingBox();
  assert.ok(popup.x>=0&&popup.x+popup.width<=320&&popup.y>=0&&popup.y+popup.height<=568);
  await page.tap('[data-pet=reset]');
  await pet.tap();
  await page.getByRole('button',{name:'收起流萤'}).tap();
  await page.reload();
  await page.locator('.mini .paw').waitFor();
  await page.getByRole('button',{name:'唤醒流萤'}).tap();
  await pet.press('Escape');
  assert.ok(await menu.isHidden());
  assert.ok(await avatar.isVisible());
});

test('答题奖励、喂食、安静模式和小屏答题栏停靠',async t=>{
  const page=await localSite(t,375);
  await page.click('.writing');
  await page.click('[data-unit=FW]');
  const pet=page.locator('#pet'),feed=page.locator('[data-pet=feed]');
  await page.locator('#companion.docked').waitFor();
  await pet.click();
  await feed.click();
  assert.equal(await pet.locator('canvas').getAttribute('data-motion'),'feed');
  assert.match(await feed.innerText(),/0/);
  await pet.click();
  await page.locator('.option').nth(1).click();
  await action(page,'submit');
  await page.locator('#pet-line').waitFor();
  assert.equal(await pet.locator('canvas').getAttribute('data-motion'),'correct');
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

test('流萤用原模型按键、表情和菜单动作，文本输入不显示按键气泡',async t=>{
  const page=await localSite(t,390);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('#firefly-atlas').evaluate(i=>i.decode());
  const pet=page.locator('#pet');
  const canvas=pet.locator('canvas');
  const wait=name=>page.locator('#pet [data-motion='+name+']').waitFor();
  const frame=()=>canvas.evaluate(c=>c.toDataURL());
  await page.mouse.move(340,90);
  await wait('look');
  const key=await page.evaluate(()=>{
    document.body.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyA',bubbles:true}));
    return document.querySelector('#pet canvas').toDataURL();
  });
  await wait('type');
  await page.click('#search');
  await page.fill('#lookup','A');
  await page.locator('#search-buddy[data-motion=type]').waitFor();
  assert.ok(await frame()!==key);
  await page.click('#dialog [data-action=close]');
  await pet.tap();
  for(const action of ['pat','cool','fire','feed']){
    await page.tap('[data-pet='+action+']');
    if(action==='cool')assert.equal(await page.locator('[data-pet=cool]').getAttribute('aria-pressed'),'true');
    else await wait(action);
  }
  await pet.tap();
  await page.click('.writing');
  await page.click('[data-unit=FW]');
  const dock=await pet.boundingBox();
  await pet.tap();
  const expanded=await pet.boundingBox();
  assert.ok(expanded.width>dock.width);
  for(const width of [390,375,320]){
    await page.setViewportSize({width,height:700});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const [left,pic,right]=await Promise.all([page.locator('.mobileBar button').first(),pet,
      page.locator('.mobileBar button').last()].map(el=>el.boundingBox()));
    assert.ok(pic.x>=left.x+left.width&&pic.x+pic.width<=right.x);
  }
  await page.setViewportSize({width:390,height:812});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const menu=await page.locator('#pet-pop').boundingBox();
  assert.ok(menu.y+menu.height<=expanded.y||menu.y>=expanded.y+expanded.height);
  await pet.tap();
  await page.locator('.option').first().click();
  await action(page,'submit');
  await wait('wrong');
});

test('墨镜保持到手动摘下，覆盖拖动、敲键、答题与交卷，不会自行重戴',async t=>{
  const page=await localSite(t,390);
  const button=page.locator('[data-pet=cool]');
  const pixel=()=>page.locator('#pet canvas').evaluate(c=>c.toDataURL());
  await page.locator('#firefly-glasses').evaluate(i=>i.decode());
  const original=await pixel();
  await page.click('#pet');
  await button.click();
  assert.equal(await button.innerText(),'摘墨镜');
  await page.click('#pet');
  const worn=await pixel();
  assert.ok(original!==worn);
  await page.keyboard.press('KeyD');
  await page.reload();
  await page.locator('#firefly-glasses').evaluate(i=>i.decode());
  assert.ok(await pixel()===worn);
  await page.click('.writing');
  await page.click('[data-unit=FW]');
  await page.locator('.option').first().click();
  await action(page,'submit');
  await action(page,'finish');
  await action(page,'confirm');
  assert.equal(await button.getAttribute('aria-pressed'),'true');
  await page.click('#pet');
  await button.click();
  await page.click('#pet');
  assert.ok(await pixel()===original);
  await page.reload();
  assert.equal(await button.getAttribute('aria-pressed'),'false');
});
