import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {projectUrl,publishableKey} from '../config.js';

const site='https://study.test/final-exam/';
const action=(page,key)=>page.locator(`[data-action="${key}"]:visible`).first().click();
const synced=page=>page.locator('#account[data-state=ok]').waitFor();
const saveKey='paper-writing-2026-autumn.selftest.v1';
const course='论文写作与学术规范/index.html';

async function device(t,browser,rows,width) {
  const context=await browser.newContext({viewport:{width,height:840}});
  t.after(()=>context.close());
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6000);
  t.after(()=>assert.deepEqual(errors,[]));
  // 本地提供线上同版 SDK 和站点，所有请求均被拦截，测试不会触达真实账号。
  await context.route('**/*',async route=>{
    const request=route.request(), url=new URL(request.url()), method=request.method();
    if(request.url().startsWith(site)){
      const file=decodeURIComponent(request.url().slice(site.length));
      if(!file||file==='index.html')return route.fulfill({path:'index.html'});
      if(file==='微电子器件物理/')return route.fulfill({path:'微电子器件物理/index.html'});
      if(file==='论文写作与学术规范/')return route.fulfill({path:course});
      if(['config.js','account.js','sync.js','answer.js','vendor/supabase-2.120.0.js'].includes(file)||
        /^vendor\/(?:fonts\/KaTeX_[\w-]+\.woff2|(?:katex|markdown-it)-[\d.]+\.(js|css))$/.test(file))return route.fulfill({path:file});
      return route.fulfill({status:404});
    }
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'* , authorization, apikey, content-type, x-client-info, x-supabase-api-version, prefer, accept-profile, content-profile',
      'access-control-allow-methods':'GET, POST, PATCH, OPTIONS'};
    if(url.origin!==projectUrl)return route.abort();
    const reply=(json,status=200)=>route.fulfill({json,status,headers});
    if(method==='OPTIONS')return route.fulfill({status:204,headers});
    assert.equal(request.headers().apikey,publishableKey);
    if(url.pathname==='/auth/v1/token'){
      const {email,password}=request.postDataJSON();
      if(password!=='test-only')return reply({code:'invalid_credentials',msg:'invalid'},400);
      const id=email.startsWith('alice')?'alice':'bob';
      return reply({access_token:'fake-'+id,refresh_token:'refresh-'+id,expires_in:3600,token_type:'bearer',user:{id,email}});
    }
    if(url.pathname==='/auth/v1/signup')return reply({id:'pending'});
    if(url.pathname==='/auth/v1/logout')return route.fulfill({status:204,headers});
    if(url.pathname==='/rest/v1/companion_preferences'){
      const id=request.headers().authorization.split('fake-')[1];
      const key='glasses/'+id;
      if(method==='GET'){
        assert.equal(url.searchParams.get('user_id'),'eq.'+id);
        return reply(rows.has(key)?[{sunglasses:rows.get(key)}]:[]);
      }
      const body=request.postDataJSON();
      assert.equal(body.user_id,id);
      assert.equal(typeof body.sunglasses,'boolean');
      rows.set(key,body.sunglasses);
      return route.fulfill({headers,status:204});
    }
    if(url.pathname!=='/rest/v1/exam_progress')return reply({error:'unexpected'},404);
    const id=request.headers().authorization.split('fake-')[1];
    const q=url.searchParams;
    if(!id)return reply({},403);
    const courseId=method==='POST'?request.postDataJSON().course_id:q.get('course_id').slice(3);
    assert.ok(['paper-writing-2026-autumn','microelectronic-devices-2026-autumn'].includes(courseId));
    const key=courseId==='paper-writing-2026-autumn'?id:id+'/devices';
    const row=rows.get(key);
    if(method!=='POST'){
      assert.equal(q.get('user_id'),'eq.'+id);
      assert.equal(q.get('course_id'),'eq.'+courseId);
    }
    if(method==='GET')return reply(row?[row]:[]);
    const data=request.postDataJSON();
    if(method==='POST'){
      assert.equal(data.user_id,id);
      if(row)return reply({code:'23505'},409);
    }else{
      assert.equal(method,'PATCH');
      if(q.get('version')!=='eq.'+row.version)return reply([]);
    }
    assert.doesNotMatch(JSON.stringify(data),/password|access_token|stem|options|why|@example/);
    rows.set(key,{progress:data.progress,version:data.version});
    return reply([{version:data.version}]);
  });
  await page.goto(site);
  await page.click('.writing');
  await page.getByText('登录同步',{exact:true}).waitFor();
  return page;
}

async function login(page,id='alice'){
  await page.click('#account');
  await page.fill('[name=email]',id+'@example.org');
  await page.fill('[name=password]','test-only');
  await page.click('#auth [type=submit]');
  await synced(page);
}
async function logout(page){
  await page.click('#account');
  await page.click('#logout');
  await page.getByText('登录同步',{exact:true}).waitFor();
}
async function refresh(page){
  await page.click('#account');
  await page.click('#sync');
  await synced(page);
}

test('账号同步：访客迁移、两台设备接力、离线重载、并发提交、错题移出、退出和换号',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const rows=new Map();
  const pc=await device(t,browser,rows,1366);
  const phone=await device(t,browser,rows,375);
  await pc.click('[data-unit=FW]');
  await pc.locator('.option').first().click();
  await action(pc,'submit');
  await action(pc,'next');
  await action(pc,'flag');
  const guest=await pc.evaluate(key=>localStorage.getItem(key),saveKey);
  await login(pc);
  await action(pc,'confirm');
  await synced(pc);
  assert.equal(rows.get('alice').progress.mistakes['FW-01'].count,1);
  await login(phone);
  assert.equal(await phone.locator('.flagged').count(),1);
  assert.equal(await phone.evaluate(()=>runs.FW.index),1);
  assert.ok(await phone.evaluate(()=>document.body.scrollWidth<=innerWidth));
  await phone.context().setOffline(true);
  await action(phone,'next');
  await phone.locator('.option').first().click();
  await phone.locator('#account:has-text("离线保存")').waitFor();
  await phone.reload();
  await phone.locator('#account:has-text("离线保存")').waitFor();
  assert.equal(await phone.evaluate(()=>runs.FW.index),2);
  await pc.locator('.option').first().click();
  await synced(pc);
  await phone.context().setOffline(false);
  await synced(phone);
  await refresh(pc);
  const fw=rows.get('alice').progress.runs.FW;
  assert.deepEqual(fw.picks,{'FW-01':'A','FW-02':'A','FW-03':'A'});
  assert.equal(await pc.evaluate(()=>runs.FW.index),2);
  await action(pc,'review');
  await action(pc,'remove');
  await action(pc,'confirm');
  await synced(pc);
  await refresh(phone);
  assert.equal(await phone.locator('#tabs .count').count(),0);
  await action(phone,'exam');
  await phone.locator('.option').first().click();
  await action(phone,'next');
  await synced(phone);
  await refresh(pc);
  await action(pc,'exam');
  assert.deepEqual(await pc.evaluate(()=>runs.exam),await phone.evaluate(()=>runs.exam));
  await logout(pc);
  assert.equal(await pc.evaluate(key=>localStorage.getItem(key),saveKey),guest);
  await login(pc,'bob');
  await action(pc,'close');
  assert.equal(await pc.locator('#tabs .count').count(),0);
  assert.equal(rows.has('bob'),false);
  await action(pc,'paper');
  await synced(pc);
  assert.equal(rows.get('bob').progress.runs.FW.index,0);
  assert.equal(rows.get('alice').progress.runs.FW.index,2);
});

test('注册等待确认，不把游客进度发送给未登录账号',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const rows=new Map(), page=await device(t,browser,rows,320);
  await page.click('#account');
  await page.click('#auth [type=button]');
  await page.fill('[name=email]','new@example.org');
  await page.fill('[name=password]','test-only');
  await page.click('#auth [type=submit]');
  await page.getByText('请到邮箱查收',{exact:false}).waitFor();
  assert.equal(rows.size,0);
});

test('同一账号切换两门课，在另一台设备续做填空题，错题与原卷分别同步',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const rows=new Map(), pc=await device(t,browser,rows,1200), phone=await device(t,browser,rows,375);
  const change=async (page,key)=>{
    await page.click('.home');
    await page.click('.'+key);
    await synced(page);
  };
  await login(pc);
  await pc.click('[data-unit=FW]');
  await action(pc,'flag');
  await synced(pc);
  await change(pc,'devices');
  await pc.click('[data-unit=C2]');
  await pc.fill('#response','6*10^21');
  await synced(pc);
  assert.equal(rows.get('alice/devices').progress.runs.C2.picks['M72-1'].text,'6*10^21');
  await login(phone);
  assert.equal(await phone.locator('.flagged').count(),1);
  await change(phone,'devices');
  assert.equal(await phone.inputValue('#response'),'6*10^21');
  await action(phone,'check');
  await action(phone,'miss');
  await synced(phone);
  await refresh(pc);
  assert.equal(await pc.locator('#tabs .count').innerText(),'1');
  await change(pc,'writing');
  assert.equal(await pc.locator('#tabs .count').count(),0);
  assert.equal(await pc.locator('.flagged').count(),1);
  assert.deepEqual(Object.keys(rows.get('alice').progress.runs),['FW']);
  assert.deepEqual(Object.keys(rows.get('alice/devices').progress.runs),['C2']);
});

test('已登录时直达 MOS 专练，首轮同步不跳回原测验，也不创建游客答卷',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const rows=new Map(), page=await device(t,browser,rows,375);
  await login(page);
  const url=site+'微电子器件物理/';
  await page.goto(url);
  await synced(page);
  await page.click('[data-unit=C2]');
  await page.fill('#response','草稿');
  await synced(page);
  await page.goto(site);
  await page.goto(url+'#MOS');
  await synced(page);
  assert.equal(await page.evaluate(()=>mode),'MOS');
  assert.equal(await page.evaluate(()=>guestProgress().runs.MOS),undefined);
  assert.equal(await page.locator('dialog[open]').count(),0);
  await action(page,'next');
  await synced(page);
  assert.equal(rows.get('alice/devices').progress.runs.MOS.index,1);
  await page.reload();
  await synced(page);
  assert.equal(await page.locator('#stem .iv').count(),1);
  assert.equal(await page.evaluate(()=>runs.C2.picks['M72-1'].text),'草稿');
});

test('首页登录后从快捷入口打开账号记录，返回首页可退出',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const rows=new Map(),pc=await device(t,browser,rows,1210),phone=await device(t,browser,rows,375);
  await login(pc);
  await pc.click('[data-unit=FW]');
  await action(pc,'flag');
  await synced(pc);
  await phone.click('.home');
  await phone.locator('#account[data-state]').waitFor();
  await phone.click('#account');
  await phone.fill('[name=email]','alice@example.org');
  await phone.fill('[name=password]','test-only');
  await phone.click('#auth [type=submit]');
  await phone.locator('#account:has-text("我的账号")').waitFor();
  await phone.click('[data-open=history]');
  await phone.locator('.destinations a').nth(1).click();
  await synced(phone);
  await action(phone,'record');
  await phone.locator('.flagged').waitFor();
  await phone.click('.home');
  await phone.locator('#account:has-text("我的账号")').waitFor();
  await logout(phone);
  await phone.click('.writing');
  await phone.locator('.original').first().waitFor();
});

test('手机答疑只在主动提交时请求模型，题面不夹带账号、密钥、答案或草稿',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const rows=new Map();
  const p=await device(t,browser,rows,375);
  const calls=[],credential='demo-test-only-credential',model='deepseek-flash';
  const services=[{id:'deepseek',name:'DeepSeek 官方',host:'api.deepseek.com'},{id:'openrouter',name:'OpenRouter',host:'openrouter.ai'}];
  const choices=[{provider:'deepseek',model,label:'DeepSeek V4.1 Flash 1214',vision:true}];
  let bound=null;
  let revision=null;
  await p.route(projectUrl+'/functions/v1/study-tutor',async route=>{
    const request=route.request();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey, authorization, content-type'};
    if(request.method()==='OPTIONS')return route.fulfill({headers,status:204});
    assert.equal(request.headers().authorization,'Bearer fake-alice');
    const body=request.postDataJSON();
    calls.push(body);
    if(body.action==='save'){
      if(bound?.provider!==body.provider)assert.equal(body.secret,credential);
      bound={provider:body.provider,model:body.model,vision:body.vision};
      revision='70000000-0000-4000-8000-000000000001';
    }else assert.ok(!JSON.stringify(body).includes(credential));
    if(body.action==='remove')revision=null;
    const json=body.action==='ask'?{answer:'提示 <img src=x onerror="throw 1">'}:{...(revision?bound:{model:null,provider:null,vision:false}),choices,services,revision};
    return route.fulfill({headers,json});
  });
  await login(p);
  await p.click('[data-unit=FW]');
  await p.click('#pet');
  await p.click('[data-pet=pat]');
  assert.equal(calls.length,0);
  await p.click('[data-pet=ask]');
  await p.locator('#ai-key').waitFor();
  assert.equal(await p.inputValue('#ai-provider'),'deepseek');
  assert.equal(await p.inputValue('#ai-model'),model);
  assert.equal(await p.isChecked('#ai-vision'),true);
  await p.click('#ai-custom summary');
  await p.selectOption('#ai-provider','openrouter');
  assert.match(await p.innerText('#ai-info'),/OpenRouter/);
  await p.click('#ai-default');
  await p.click('#ai-custom summary');
  assert.match(await p.innerText('#ai-info'),/DeepSeek/);
  await p.fill('#ai-key',credential);
  assert.equal(await p.locator('#ai-buddy[data-motion=type]').count(),0);
  assert.deepEqual(calls.map(c=>c.action),['status']);
  if(process.env.TUTOR_SHOTS)await p.screenshot({path:'../scratch/ai-setup.png'});
  await p.click('#ai-save');
  await p.fill('#ai-input','为什么？');
  assert.equal(await p.locator('#ai-buddy[data-motion=type]').count(),1);
  assert.equal(await p.inputValue('#ai-key'),'');
  assert.equal(calls.length,2);
  await p.fill('#ai-input','');
  await p.click('#ai-hint');
  await p.locator('.ai-msg.answer').waitFor();
  assert.match(calls.at(-1).question,/提示/);
  assert.equal(calls.at(-1).intent,'hint');
  assert.match(calls.at(-1).context,/A\. /);
  assert.equal(await p.locator('#ai-thread img').count(),0);
  await p.fill('#ai-input','再提示一下');
  await p.click('#ai-related');
  await p.locator('.ai-msg.answer').nth(1).waitFor();
  assert.equal(calls.at(-1).intent,'follow');
  assert.match(calls.at(-1).context,/A\. /);
  assert.equal(calls.at(-1).turns.length,1);
  if(process.env.TUTOR_SHOTS)await p.screenshot({path:'../scratch/ai-talk.png'});
  await p.click('#ai-close');
  await p.locator('.option').first().click();
  await action(p,'submit');
  assert.equal(calls.length,4);
  await p.click('#ai-quick');
  await p.locator('.ai-msg.answer').waitFor();
  assert.equal(calls.length,6);
  assert.equal(calls.at(-1).intent,'explain');
  assert.equal(calls.at(-1).context,calls[2].context);
  assert.deepEqual(calls.at(-1).turns,[]);
  assert.doesNotMatch(JSON.stringify(calls.at(-1)),/@example|答案解析|参考答案|fake-alice/);
  assert.ok(!JSON.stringify(await p.context().storageState()).includes(credential));
  assert.ok(!JSON.stringify([...rows]).includes(credential));
  await p.click('#ai-close');
  await p.goto(site+'微电子器件物理/');
  await synced(p);
  await p.goto(site+'微电子器件物理/#M27-2');
  await p.fill('#response','模拟草稿，不允许外发');
  assert.equal(await p.locator('#pet [data-motion=type]').count(),1);
  await p.click('#ai-quick');
  await p.locator('.ai-msg.answer').waitFor();
  assert.doesNotMatch(JSON.stringify(calls.at(-1)),/模拟草稿/);
  await p.click('#ai-close');
  await action(p,'finals');
  await p.click('[data-unit=X3]');
  await action(p,'sheet');
  await p.click('dialog [data-index="2"]');
  await p.click('#ai-quick');
  await p.locator('.ai-msg.answer').waitFor();
  assert.match(calls.at(-1).images[0],/^data:image\/jpeg;base64,/);
  assert.ok(calls.at(-1).images[0].length<=180000);
  await p.uncheck('#ai-images');
  await p.click('#ai-send');
  await p.locator('.ai-msg.answer').nth(1).waitFor();
  assert.equal(calls.at(-1).images,undefined);
  assert.equal(await p.isChecked('#ai-images'),false);
  await p.click('#ai-config');
  await p.click('#ai-custom summary');
  await p.fill('#ai-model','deepseek-v4-pro');
  assert.equal(await p.isChecked('#ai-vision'),false);
  await p.click('#ai-save');
  await p.locator('#ai-input').waitFor();
  assert.equal(calls.at(-1).model,'deepseek-v4-pro');
  assert.equal(calls.at(-1).secret,undefined);
  await p.click('#ai-config');
  await p.click('#ai-custom summary');
  await p.fill('#ai-key',credential);
  await p.selectOption('#ai-provider','openrouter');
  assert.equal(await p.inputValue('#ai-key'),'');
  await p.fill('#ai-model','vendor/model:free');
  await p.click('#ai-save');
  assert.match(await p.innerText('#ai-state'),/密钥/);
  await p.fill('#ai-key',credential);
  assert.equal(await p.innerText('#ai-state'),'');
  await p.click('#ai-save');
  await p.locator('#ai-input').waitFor();
  assert.equal(calls.at(-1).model,'vendor/model:free');
  await p.click('#ai-config');
  await p.click('#ai-custom summary');
  await p.click('#ai-default');
  assert.equal(await p.inputValue('#ai-provider'),'deepseek');
  assert.equal(await p.inputValue('#ai-model'),model);
  await p.click('#ai-remove');
  await p.click('#ai-delete');
  await p.locator('#ai-key').waitFor();
  assert.equal(revision,null);
  assert.equal(await p.locator('.ai-msg').count(),0);
  assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
});

test('墨镜在首页与课程之间、不同设备和离线重连后同步，退出和换号隔离',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const rows=new Map();
  const first=await device(t,browser,rows,390);
  const second=await device(t,browser,rows,1280);
  const wait=(p,on)=>p.waitForFunction(value=>document.querySelector('[data-pet=cool]').getAttribute('aria-pressed')===value,String(on));
  async function toggle(p){
    await p.click('#pet');
    await p.click('[data-pet=cool]');
    await p.click('#pet');
  }
  await login(first);
  await toggle(first);
  await wait(first,true);
  await first.waitForFunction(()=>Object.keys(localStorage).some(k=>k.endsWith('.alice')&&k.includes('glasses')&&!JSON.parse(localStorage[k]).pending));
  assert.equal(rows.get('glasses/alice'),true);
  await login(second);
  await wait(second,true);
  await second.goto(site);
  await wait(second,true);
  const tab=await second.context().newPage();
  tab.setDefaultTimeout(6000);
  await tab.goto(site+'微电子器件物理/');
  await synced(tab);
  await wait(tab,true);
  await logout(first);
  await wait(first,false);
  await login(first,'bob');
  await wait(first,false);
  await second.context().setOffline(true);
  await toggle(second);
  await wait(second,false);
  await wait(tab,false);
  await tab.close();
  assert.equal(rows.get('glasses/alice'),true);
  await second.context().setOffline(false);
  await second.evaluate(()=>window.dispatchEvent(new Event('online')));
  await second.waitForFunction(()=>Object.keys(localStorage).some(k=>k.endsWith('.alice')&&k.includes('glasses')&&!JSON.parse(localStorage[k]).pending));
  assert.equal(rows.get('glasses/alice'),false);
  await logout(first);
  await login(first);
  await wait(first,false);
});

test('悬停同层答疑，公式与 Markdown 本地排版，读题、选项和换题互不干扰',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const p=await device(t,browser,new Map(),1440);
  const calls=[],network=[];
  const model='deepseek-flash',provider='deepseek',vision=true;
  const answer=String.raw`**关键概念**

- 电子在原子中的运动可以用圆周运动模型近似。
- 向心力由库仑引力提供：\( F = k \frac{Zq^2}{r^2} \)，等于 \( \frac{mv^2}{r} \)。
- 电子的总能量为 $E = \frac{1}{2}mv^2 + V$，其中势能为 $V = -k\frac{Zq^2}{r}$。

### 思路和步骤

1. 先确认电子所在的轨道半径 \(r\) 是否变化。
2. 结合动能和势能比较总能量。

\[
E = -\frac{kZq^2}{2r}
\]

$$q_1^2 + q_2^2$$

**提醒**：区分原子核的电荷和电子数。

<img src=x onerror="throw 1"> ![图](https://invalid.example/)
\(\includegraphics{https://invalid.example/}\) [链接](javascript:alert(1))`;
  p.on('request',req=>network.push(req.url()));
  await p.route(projectUrl+'/functions/v1/study-tutor',async route=>{
    const request=route.request();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey, authorization, content-type'};
    if(request.method()==='OPTIONS')return route.fulfill({headers,status:204});
    const body=request.postDataJSON();
    calls.push(body);
    const json=body.action==='ask'?{answer}:{provider,model,vision,revision:'rev1',
      services:[{id:provider,name:'DeepSeek 官方',host:'api.deepseek.com'}],
      choices:[{model,provider,vision,label:'DeepSeek V4.1 Flash 1214'}]};
    return route.fulfill({headers,json});
  });
  await login(p);
  await p.goto(site+'微电子器件物理/#M77-1');
  await synced(p);
  const pet=p.locator('#pet'),menu=p.locator('#pet-menu'),bubble=p.locator('#pet-pop');
  await pet.hover();
  await menu.waitFor();
  await p.mouse.move(5,5);
  await menu.waitFor({state:'hidden'});
  await pet.hover();
  await p.locator('[data-pet=ask]').hover();
  await p.waitForTimeout(420);
  assert.ok(await menu.isVisible());
  assert.equal(calls.length,0);
  await p.click('[data-pet=ask]');
  await p.locator('#ai-input').waitFor();
  assert.ok(await menu.isHidden());
  assert.ok(await bubble.locator('#tutor').isVisible());
  assert.equal(await p.locator('dialog[open],:modal').count(),0);
  assert.deepEqual(calls.map(c=>c.action),['status']);
  const before=await p.evaluate(()=>scrollY);
  await p.click('#ai-send');
  const result=p.locator('.ai-msg.answer');
  await result.waitFor();
  assert.equal(await result.locator('strong').first().innerText(),'关键概念');
  assert.equal(await result.locator('ul>li').count(),3);
  assert.equal(await result.locator('ol>li').count(),2);
  assert.equal(await result.locator('h3').innerText(),'思路和步骤');
  assert.equal(await result.locator('.katex-display').count(),2);
  assert.ok(await result.locator('.katex .mfrac').count()>=5);
  assert.equal(await result.locator('img,a,script').count(),0);
  assert.ok(!network.some(u=>u.includes('invalid.example')));
  assert.equal(await p.evaluate(()=>scrollY),before);
  const panel=await bubble.boundingBox(),paper=await p.locator('.paper').boundingBox();
  assert.ok(panel.x>=paper.x+paper.width&&panel.width<=360&&panel.height<600);
  assert.ok(await p.locator('.mobileBar [data-action=sheet]').isVisible());
  await p.evaluate(()=>document.fonts.ready);
  if(process.env.TUTOR_SHOTS)await p.screenshot({path:'../scratch/float-desktop.png'});
  await action(p,'sheet');
  await p.locator('dialog[open] .cell').first().waitFor();
  await p.keyboard.press('Escape');
  assert.ok(await result.isVisible());
  await p.locator('.option').first().click();
  assert.ok(await p.locator('.option input').first().isChecked());
  await action(p,'submit');
  assert.ok(await result.isVisible());
  await p.fill('#ai-input','我想再问一下');
  await p.click('#ai-minimize');
  assert.ok(await bubble.isHidden());
  await pet.hover();
  await p.getByText('继续答疑',{exact:true}).click();
  assert.equal(await p.inputValue('#ai-input'),'我想再问一下');
  await p.click('#ai-back');
  await p.click('[data-pet=ask]');
  assert.equal(calls.length,2);
  for(const width of [1024,820,390,320]){
    await p.setViewportSize({width,height:width===320?568:844});
    await p.waitForFunction(w=>innerWidth===w,width);
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const r=await bubble.boundingBox();
    assert.ok(r.x>=0&&r.x+r.width<=width&&r.y>=0&&r.y+r.height<=p.viewportSize().height);
    if(width>800){
      const paper=await p.locator('.paper').boundingBox();
      assert.ok(r.x>=paper.x+paper.width);
    }
    assert.ok(await p.locator('.tutor-body').evaluate(e=>e.scrollHeight>e.clientHeight&&e.clientWidth===e.scrollWidth));
    assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
    if(process.env.TUTOR_SHOTS)await p.screenshot({path:'../scratch/float-'+width+'.png'});
  }
  await p.setViewportSize({width:1366,height:860});
  await action(p,'next');
  assert.equal(await result.count(),0);
  assert.equal(await p.inputValue('#ai-input'),'');
  assert.equal(calls.length,2);
  await p.click('#ai-quick');
  await result.waitFor();
  assert.equal(calls.length,3);
  assert.notEqual(calls.at(-1).context,calls[1].context);
  assert.deepEqual(calls.at(-1).turns,[]);
  await p.keyboard.press('Escape');
  assert.ok(await bubble.isHidden());
});

test('带图题与闲聊交替发送，流萤只获得实时状态和该模式历史，动作不调用模型',async t=>{
  const {createTutor}=await import('../supabase/functions/study-tutor/handler.js');
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const p=await device(t,browser,new Map(),390);
  const bodies=[],upstream=[];
  const server={origin:new URL(site).origin,url:'https://db.test',anon:'anon',service:'fake-service'};
  const row={provider:'deepseek',model:'deepseek-flash',vision:true,revision:'70000000-0000-4000-8000-000000000001'};
  const handle=createTutor(server,async(url,init)=>{
    if(url.endsWith('/user'))return Response.json({id:'alice'});
    if(url.endsWith('/study_tutor'))return Response.json({...row,secret:'dummy-provider-key'});
    assert.equal(url,'https://api.deepseek.com/chat/completions');
    const {messages}=JSON.parse(init.body);
    upstream.push(JSON.stringify(messages));
    const content=typeof messages.at(-1).content==='string'?'最后一个汉堡刚吃完，你还摸了摸我的头。嗯……墨镜差点滑下来了。':'测试解析，当前题目的质子数为14。';
    return Response.json({choices:[{message:{content}}]});
  });
  await p.route(projectUrl+'/functions/v1/study-tutor',async route=>{
    const req=route.request(),method=req.method();
    if(method==='POST')bodies.push(req.postDataJSON());
    const response=await handle(new Request(req.url(),{method,headers:{...req.headers(),origin:server.origin},body:req.postData()}));
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  });
  await login(p);
  await p.goto(site+'微电子器件物理/#M77-1');
  await synced(p);
  const interact=name=>p.click('[data-pet='+name+']');
  await p.click('#pet');
  for(const action of ['cool','quiet','feed','pat'])await interact(action);
  assert.equal(bodies.length,0);
  await interact('ask');
  const field=p.locator('#ai-input');
  await field.waitFor();
  assert.ok(await p.isChecked('#ai-images'));
  assert.equal(upstream.length,0);
  async function send(text,button='#ai-send'){
    await field.fill(text);
    const count=upstream.length;
    const visible=await p.locator('.ai-msg.answer').count();
    await p.click(button);
    await p.locator('.ai-msg.answer').nth(visible).waitFor();
    assert.equal(upstream.length,count+1);
    return bodies.at(-1);
  }
  const chat=await send('还剩几个汉堡，刚才我做了什么？');
  assert.equal(chat.intent,'chat');
  assert.deepEqual(chat.pet,{glasses:true,quiet:true,burgers:0,streak:0,recent:'pat'});
  assert.match(upstream[0],/戴墨镜.*安静.*摸头.*剩0个汉堡/);
  assert.equal(chat.images,undefined);
  assert.equal(chat.context,undefined);
  assert.equal(await p.locator('#companion').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
  if(process.env.TUTOR_SHOTS){
    await field.fill('你和银狼玩游戏时也戴墨镜吗？');
    await p.screenshot({path:'../scratch/firefly-conversation.png'});
  }
  const lecture=await send('');
  assert.equal(lecture.intent,'explain');
  assert.equal(lecture.images.length,1);
  assert.deepEqual(lecture.turns,[]);
  assert.match(upstream[1],/首行给答案.*易错/);
  assert.doesNotMatch(upstream[1],/摸头|墨镜|汉堡/);
  const more=await send('你和银狼平时玩什么游戏？');
  assert.equal(more.turns.length,1);
  assert.equal(more.turns[0].q,chat.question);
  assert.match(upstream[2],/正面突击/);
  const follow=await send('为什么选这个？','#ai-related');
  assert.equal(follow.intent,'follow');
  assert.equal(follow.context,lecture.context);
  assert.equal(follow.turns.length,1);
  assert.match(upstream[3],/测试解析/);
  assert.doesNotMatch(upstream[3],/银狼|摸头/);
  await p.click('#ai-minimize');
  await p.locator('.option').first().click();
  await action(p,'submit');
  assert.equal(upstream.length,4);
  await p.click('#pet');
  await interact('ask');
  const progress=await send('我现在进度怎么样？');
  assert.equal(progress.pet.done,1);
  assert.equal(progress.pet.course,'devices');
  assert.equal(progress.pet.burgers,1);
  assert.equal(progress.pet.recent,'right');
  assert.equal(progress.pet.streak,1);
  assert.match(upstream[4],/连对1题.*微电子器件物理.*已提交1题/);
  for(const i of [0,2,4]){
    assert.doesNotMatch(upstream[i],/base64|测试解析|protons|image_url|A\. increase|题目来源|dummy-provider-key/);
    assert.doesNotMatch(JSON.stringify(bodies[i+1]),/"context"|"images"|测试解析|protons/);
  }
  await p.click('#ai-clear');
  const after=await send('你好');
  assert.deepEqual(after.turns,[]);
});
