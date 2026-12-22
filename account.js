import {projectUrl, publishableKey} from './config.js';
import {equal, reconcile} from './sync.js';

// 只在已配置的在线版加载官方客户端。版本和校验值与测试所用的 npm 包一致。
function loadClient() {
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('./vendor/supabase-2.120.0.js',import.meta.url).href;
    script.integrity='sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV';
    script.crossOrigin='anonymous';
    script.onload=()=>resolve(window.supabase);
    script.onerror=reject;
    document.head.append(script);
  });
}

// 同一账号在首页与各课程共享一条偏好。串行写入，避免慢请求覆盖新点击。
function companionSync(client,companion,project){
  let active;
  function cache(s){
    try{localStorage.setItem(s.key,JSON.stringify({value:s.value,pending:s.pending}))}catch{}
  }
  async function sync(s=active){
    if(!s||s!==active||s.busy||!navigator.onLine)return;
    s.busy=true;
    try{
      if(!s.pending){
        const version=s.version;
        const {data,error}=await client.from('companion_preferences')
          .select('sunglasses').eq('user_id',s.id).maybeSingle();
        if(s!==active)return;
        if(!error&&!s.pending&&version===s.version){
          s.value=data?.sunglasses===true;
          cache(s);
          companion.wear(s.value);
        }
      }
      while(s===active&&s.pending){
        const value=s.value;
        const {error}=await client.from('companion_preferences')
          .upsert({user_id:s.id,sunglasses:value});
        if(error||s!==active)return;
        if(value===s.value){
          s.pending=false;
          cache(s);
        }
      }
    }catch{
      // 离线时保留待同步的选择，重新联网或再次打开时重试。
    }finally{s.busy=false}
  }
  const refresh=()=>{if(!document.hidden)sync()};
  // 另一标签页刚切换过墨镜时，立即显示最新选择，忽略切换前发出的读取请求。
  window.addEventListener('storage',event=>{
    const s=active;
    if(!s||event.key!==s.key)return;
    let latest;
    try{latest=JSON.parse(localStorage.getItem(s.key))}catch{return}
    if(typeof latest?.value!=='boolean')return;
    s.version++;
    s.value=latest.value;
    s.pending=latest.pending===true;
    companion.wear(s.value);
  });
  for(const event of ['online','focus','pageshow'])window.addEventListener(event,refresh);
  document.addEventListener('visibilitychange',refresh);
  setInterval(refresh,60000);
  return user=>{
    active=null;
    if(!user)return companion.bindGlasses();
    const key='final-exam.glasses.v1.'+project+'.'+user.id;
    let cached;
    try{cached=JSON.parse(localStorage.getItem(key))}catch{}
    const s=active={key,id:user.id,version:0,value:cached?.value===true,pending:cached?.pending===true};
    companion.bindGlasses(s.value,value=>{
      if(s!==active)return;
      s.version++;
      s.value=value;
      s.pending=true;
      cache(s);
      sync(s);
    });
    setTimeout(()=>sync(s),0);
  };
}

export function createAccount(app) {
  const {course,storeKey,readProgress,emptyProgress,guestProgress,displayProgress,
    loadGuest,offerMerge,toast,popup,btn,icon,esc,storageWarning}=app;
  const button=document.getElementById('account');
  const dialog=document.getElementById('dialog');
  const project=new URL(projectUrl || location.origin).hostname;
  const cacheKey=id=>storeKey+'.'+project+'.'+id;
  let client, current=null, timer, bindCompanion;

  // 账号切换时撤销旧对话。密钥只在保存那次提交，不进入学习记录、备份或 SDK 缓存。
  function bindAccountTools(user){
    bindCompanion?.(user);
    app.tutor?.bind(user?async (payload,signal)=>{
      const {data:{session}}=await client.auth.getSession();
      if(!session||session.user.id!==user.id)throw Error('auth');
      const response=await fetch(projectUrl+'/functions/v1/study-tutor',{
        method:'POST',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
        headers:{apikey:publishableKey,authorization:'Bearer '+session.access_token,'content-type':'application/json'},
        signal:AbortSignal.any?AbortSignal.any([signal,AbortSignal.timeout(60000)]):signal,
        body:JSON.stringify(payload)
      });
      if(response.status===404)throw Error('missing');
      if(response.status===401)throw Error('auth');
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'unavailable');
      return result;
    }:null);
  }

  function status(label,state='') {
    button.hidden=false;
    button.dataset.state=state;
    button.innerHTML=icon(course?'cloud':'user')+label;
  }
  function notify(message) {
    popup('账号同步',`<p>${esc(message)}</p>`,btn('close','知道了','fill'));
  }
  function login(register=false) {
    popup(register?'注册刷题账号':'登录刷题账号',`
      <p class="small">在手机和电脑上使用同一账号，自动同步错题、答题卡和成绩。</p>
      <form id="auth">
        <label>邮箱<input name="email" type="email" inputmode="email" autocomplete="username" required placeholder="name@example.com"></label>
        <label>密码<input type="password" name="password" required autocomplete="${register?'new-password':'current-password'}" ${register?'minlength="8" placeholder="至少 8 位"':''}></label>
        <p role="alert"></p>
        <button type="submit" class="primary wide">${register?'注册':'登录'}</button>
        <button type="button" class="quiet wide">${register?'已有账号，去登录':'没有账号？注册'}</button>
      </form>
      <p class="small">本机游客记录由你决定是否合并。公用设备使用后请退出账号。</p>`);
    const form=document.getElementById('auth');
    form.querySelector('[type=button]').onclick=()=>login(!register);
    form.onsubmit=async event=>{
      event.preventDefault();
      const errorBox=form.querySelector('[role=alert]');
      errorBox.textContent='';
      const credentials={email:form.elements.email.value.trim(),password:form.elements.password.value};
      for(const el of form.elements)el.disabled=true;
      try {
        const {data,error}=register ?
          await client.auth.signUp({...credentials,options:{emailRedirectTo:location.origin+location.pathname}}) :
          await client.auth.signInWithPassword(credentials);
        if(error)throw error;
        if(register&&!data.session)notify('请到邮箱查收确认链接，验证后即可登录。若已注册，请直接登录。');
      }catch(error){
        const messages={invalid_credentials:'邮箱或密码有误，请重新输入。',email_not_confirmed:'请先在邮箱中确认注册。',
          signup_disabled:'本站未开放自助注册，请联系管理员创建账号。',weak_password:'密码强度不足，请换一个更长的密码。',
          email_address_not_authorized:'本站暂时无法向此邮箱发送确认邮件，请联系管理员。',user_already_exists:'邮箱已注册，请登录。'};
        errorBox.textContent=messages[error.code]||(error.status===429?'操作频繁，请稍后重试。':'暂时无法连接账号服务，请检查网络或联系管理员。');
      }finally{
        for(const el of form.elements)el.disabled=false;
      }
    };
  }

  function getGuest() {
    try {
      const guest=guestProgress(), exam=guest.runs.exam;
      // 旧版打开页面就会生成一张空白卷，不把它当作练习迁移。
      if(exam&&!exam.finished&&!exam.index&&!exam.flags.length&&!Object.values(exam.picks).some(Boolean))delete guest.runs.exam;
      if(Object.keys(guest.mistakes).length||Object.keys(guest.runs).length)return guest;
    }catch{toast('游客记录无法读取，原记录仍保留在本机。')}
  }
  function panel() {
    const s=current;
    if(!s)return login();
    if(s.conflict)return choose(s);
    const guest=getGuest();
    const detail=s.error || (dirty(s)?'有本机记录等待同步。':s.synced?'上次同步 '+s.synced:'正在检查云端进度。');
    popup('账号与同步',`<p><b>${esc(s.user.email||'已登录')}</b></p><p>${esc(detail)}</p>
      <p class="small">仅同步本门课的作答内容和错题记录。退出后返回游客模式，不影响其他设备。</p>`,
      '<button id="logout" class="quiet">退出登录</button>'+
      (guest?'<button id="merge" class="btn">合并游客记录</button>':'')+
      '<button id="sync" class="primary">立即同步</button>');
    if(guest)document.getElementById('merge').onclick=()=>offerMerge(guest,true);
    document.getElementById('sync').onclick=()=>{dialog.close();sync(s,true)};
    bindLogout();
  }
  function bindLogout(){
    document.getElementById('logout').onclick=async event=>{
      event.target.disabled=true;
      try {
        const {error}=await client.auth.signOut({scope:'local'});
        if(error)throw error;
      }catch{notify('退出未完成，请检查网络后重试。')}
    };
  }
  function choose(s) {
    const {remote,conflicts}=s.conflict;
    const label=app.runLabel;
    const info=r=>r?(r.finished?'已交卷':'第 '+(r.index+1)+' 题')+' · 已提交 '+r.submitted.length+' 题':'已移除';
    popup('两台设备的进度不同',`<p>请选择以下冲突练习要保留的版本。其他练习和错题会自动合并。</p>`+
      conflicts.map(k=>`<p><b>${esc(label(k))}</b><br>本机　${info(s.progress.runs[k])}<br>云端　${info(remote.progress.runs[k])}</p>`).join(''),
      '<button id="keepRemote" class="btn">保留云端</button><button id="keepLocal" class="primary">保留本机</button>');
    for(const side of ['Local','Remote'])document.getElementById('keep'+side).onclick=()=>{
      if(current!==s)return;
      dialog.close();
      s.conflict=null;
      accept(s,remote,side.toLowerCase());
      sync(s);
    };
  }
  const dirty=s=>!equal(s.progress,s.base);
  function persist(s) {
    const {version,base,progress,asked}=s;
    try{localStorage.setItem(cacheKey(s.user.id),JSON.stringify({version,base,progress,asked}))}
    catch{storageWarning()}
  }
  function save(data) {
    const s=current;
    s.progress=structuredClone(data);
    persist(s);
    if(s.conflict)return;
    status(navigator.onLine?'待同步':'离线保存','warn');
    clearTimeout(timer);
    timer=setTimeout(()=>sync(s),500);
  }
  function switchUser(user) {
    if(current?.user.id===user?.id)return;
    bindAccountTools(user);
    clearTimeout(timer);
    dialog.close();
    const previous=current;
    current=null;
    if(previous&&!dirty(previous)){
      try{localStorage.removeItem(cacheKey(previous.user.id))}catch{}
    }
    if(!user){
      status('登录同步');
      loadGuest();
      return;
    }
    let cache;
    try {
      const saved=JSON.parse(localStorage.getItem(cacheKey(user.id)));
      if(saved)cache={progress:readProgress(saved.progress),base:readProgress(saved.base),version:saved.version,asked:saved.asked};
    }catch{toast('无法读取本机账号缓存，正在检查云端进度。')}
    const s=current={user,progress:emptyProgress(),base:emptyProgress(),version:0,asked:false,...cache,
      busy:false,initial:true,conflict:null};
    displayProgress(s.progress,true);
    sync(s);
  }
  function accept(s,remote,side) {
    const {progress,conflicts}=reconcile(s.base,s.progress,remote.progress,side);
    if(conflicts.length&&!side){
      s.conflict={remote,conflicts};
      status('选择进度','warn');
      if(!dialog.open)choose(s);
      return false;
    }
    if(!equal(progress,s.progress)){
      // 确认弹窗可能仍引用旧的练习，撤销它再切换数据。
      dialog.close();
      displayProgress(progress,s.initial||!!side);
    }
    s.progress=progress;
    s.base=remote.progress;
    s.version=remote.version;
    persist(s);
    return true;
  }
  const table=()=>client.from('exam_progress');
  const own=(query,s)=>query.eq('user_id',s.user.id).eq('course_id',course);
  async function pull(s) {
    const {data,error}=await own(table().select('version,progress'),s).maybeSingle();
    if(error)throw error;
    if(s!==current)return false;
    if(!data&&s.version)throw Error('云端记录已移除，已暂停同步。请先备份本机进度。');
    if(!data||data.version===s.version)return true;
    return accept(s,{version:data.version,progress:readProgress(data.progress)});
  }
  async function push(s) {
    // 仅在版本仍匹配时写入。若另一设备先保存，重新拉取并合并。
    const progress=s.progress, version=s.version+1;
    const query=s.version ?
      own(table().update({version,progress}),s).eq('version',s.version) :
      table().insert({user_id:s.user.id,course_id:course,progress,version});
    const {data,error}=await query.select('version');
    if(s!==current)return false;
    if(error?.code==='23505')return false;
    if(error)throw error;
    if(!data.length)return false;
    s.base=progress;
    s.version=version;
    persist(s);
    return true;
  }

  async function sync(s,manual=false) {
    if(!s||current!==s||s.busy||s.conflict)return;
    if(!navigator.onLine){status('离线保存','warn');return}
    s.busy=true;
    status('同步中');
    try {
      let refresh=s.initial||manual||!dirty(s);
      for(let i=0;i<4;i++){
        if(refresh&&!await pull(s))return;
        if(s!==current)return;
        if(!dirty(s))break;
        refresh=!await push(s);
        if(s!==current)return;
      }
      if(dirty(s))throw Error('进度在变化，稍后自动重试。');
      s.initial=false;
      s.error=null;
      s.synced=new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
      status('已同步','ok');
      if(manual)toast('已同步最新进度');
      if(!s.asked&&!dialog.open){
        const guest=getGuest();
        s.asked=true;
        persist(s);
        if(guest)offerMerge(guest,true);
      }
    }catch(error){
      if(current!==s)return;
      s.error=error.code==='PGRST205'?'未找到进度表，请检查是否已执行建表脚本。':
        error.code==='42501'?'没有访问权限，请检查进度表的权限和登录状态。':
        error instanceof Error&&/^(云端|进度|记录|答题|练习|题号)/.test(error.message)?error.message:
        '同步未完成，请检查网络和账号。恢复联网后将自动重试。';
      status(navigator.onLine?'同步失败':'离线保存','warn');
      if(manual)notify(s.error);
    }finally{
      s.busy=false;
    }
  }

  async function start() {
    if(!projectUrl||!publishableKey)return;
    status('连接中');
    try{
      const sdk=await loadClient();
      client=sdk.createClient(projectUrl,publishableKey,{
        auth:{storageKey:'final-exam.'+project+'.auth'},
        global:{fetch:(url,options={})=>{
          const timeout=AbortSignal.timeout?.(15000);
          const signal=options.signal&&timeout&&AbortSignal.any ?
            AbortSignal.any([options.signal,timeout]) : options.signal||timeout;
          return fetch(url,{...options,signal});
        }}
      });
      if(app.companion)bindCompanion=companionSync(client,app.companion,project);
      status('登录同步');
      // 首页只管理身份。进度校验、合并与同步由课程页负责。
      if(!course){
        let user=null;
        button.onclick=()=>{
          if(!user)return login();
          popup('我的账号','<p>'+esc(user.email||'已登录')+'</p><p>进入课程后可同步该课程的学习进度。</p>',
            '<button id="logout" class="btn">退出登录</button>');
          bindLogout();
        };
        client.auth.onAuthStateChange((event,session)=>{
          const next=session?.user||null;
          if(next?.id===user?.id)return;
          user=next;
          bindAccountTools(user);
          dialog.close();
          status(user?'我的账号':'登录同步');
          app.onSession(user);
        });
        return;
      }
      button.onclick=panel;
      client.auth.onAuthStateChange((event,session)=>{
        // 留到回调结束后再发起请求，避免与 SDK 的会话锁互相等待。
        setTimeout(()=>switchUser(session?.user||null),0);
      });
      const check=()=>sync(current);
      window.addEventListener('online',check);
      window.addEventListener('offline',()=>{if(current)status('离线保存','warn')});
      window.addEventListener('focus',check);
      document.addEventListener('visibilitychange',()=>{
        if(!document.hidden||current&&dirty(current))check();
      });
      setInterval(()=>{if(!document.hidden)check()},45000);
    }catch{
      status('仅本地','warn');
      button.onclick=()=>notify('账号服务未加载，暂时使用游客模式。请检查网络后刷新。');
    }
  }
  return {start,save,get user(){return current?.user}};
}
