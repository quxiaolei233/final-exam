// 只取当前题面，不遍历整页、答案区、账号信息或用户输入框。
function tutorContext(){
  const question=document.querySelector('#stem');
  const entry=[...document.querySelectorAll('.entry')].find(el=>{
    const r=el.getBoundingClientRect();
    return r.bottom>70&&r.top<innerHeight;
  });
  const stem=question||entry?.querySelector('.question');
  const title=document.querySelector('h1')?.textContent||'期末自测';
  const source=document.title+' · '+title;
  if(!stem){
    const names=[...document.querySelectorAll('.cover h2,.original h2,.course h2,.chapter')];
    const text=[source,...names.map(el=>{
      const copy=el.cloneNode(true);
      copy.querySelectorAll('small,svg,.num').forEach(part=>part.remove());
      return copy.textContent.trim();
    })].join('\n');
    return {caption:'当前页面 · '+title,text:text.slice(0,6000),pictures:[],hasQuestion:false};
  }
  const choices=question?document.querySelectorAll('.option .choice'):entry.querySelectorAll('li');
  const pictures=[];
  function extract(node){
    if(node.nodeType===Node.TEXT_NODE)return node.textContent;
    if(node.nodeType!==Node.ELEMENT_NODE)return '';
    if(node.matches('img')){
      const src=node.getAttribute('src')||'';
      if(/^data:image\/(jpeg|png|webp|gif);base64,/i.test(src)){
        pictures.push(src);
        return ' [题图 '+pictures.length+'] ';
      }
      return '';
    }
    if(node.matches('svg'))return ' '+(node.getAttribute('aria-label')||'')+' ';
    if(node.matches('br'))return '\n';
    const text=[...node.childNodes].map(extract).join('');
    if(node.matches('sup'))return '^('+text+')';
    if(node.matches('sub'))return '_('+text+')';
    return text+(node.matches('p,div')?'\n':'');
  }
  const prompt=[source,extract(stem),...Array.from(choices,(el,i)=>
    (question?String.fromCharCode(65+i)+'. ':'')+extract(el).trim())].join('\n').trim();
  return {
    text:prompt.slice(0,6000),pictures,hasQuestion:true,
    caption:(question?'本题':'错题')+(choices.length?' · '+choices.length+' 个选项':'')+
      (pictures.length?' · '+pictures.length+' 张图':'')+(prompt.length>6000?' · 已截短':'')
  };
}

async function tutorImage(src){
  const image=new Image();
  image.src=src;
  await image.decode();
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d');
  let ratio=Math.min(1,768/Math.max(image.naturalWidth,image.naturalHeight));
  for(let attempt=0;attempt<4;attempt++){
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const value=canvas.toDataURL('image/jpeg',.82);
    if(value.length<=180000)return value;
    ratio*=.75;
  }
  throw Error('picture');
}

const tutor=(()=>{
  const dialog=$('tutor'),secret=$('ai-key'),input=$('ai-input'),picker=$('ai-model');
  const errors={
    auth:'请重新登录后再试。',key:'服务商拒绝了密钥，请在模型设置里更换。',
    invalid:'请检查模型、密钥或输入长度。',quota:'模型账户余额不足或超出服务商限额。',
    limited:'已达到提问上限，每分钟 6 次，每天 60 次。',provider:'模型暂时无法回答，请稍后再试。',
    changed:'账号的密钥已变更，请重新连接。',picture:'题图压缩失败，可以取消附图后再试。',
    storage:'密钥服务尚未就绪，请联系站点管理员。',timeout:'请求超时，服务商可能已经计费。',
    unavailable:'无法连接答疑服务，请检查网络或联系站点管理员。',missing:'站点尚未部署答疑服务，仍可复制题目。'
  };
  let request=null,context=null,config=null,turns=[],pending=null;
  function clearHistory(){
    turns=[];
    $('ai-thread').replaceChildren();
    $('ai-clear').hidden=true;
  }
  const state=text=>$('ai-state').textContent=text;
  function reset(){
    pending?.abort();
    pending=null;
    input.value=secret.value='';
    clearHistory();
    $('ai-pics').replaceChildren();
    $('ai-context').textContent='';
    context=config=null;
  }
  function close(){
    dialog.close();
    reset();
  }
  function show(view){
    for(const id of ['settings','chat','login','retry','stop'])$('ai-'+id).hidden=id!==view;
    $('ai-config').hidden=!config||!config.model||!['settings','chat'].includes(view);
    $('ai-config').textContent=view==='settings'?'返回提问':'模型设置';
    $('ai-confirm').hidden=true;
    $('ai-remove').hidden=!config?.model;
    $('ai-save').textContent=config?.model?'替换密钥':'加密保存';
    $('ai-thread').hidden=view==='settings';
    if(view!=='settings')secret.value='';
  }
  function display(){
    const active=config.choices.find(c=>c.model===config.model);
    picker.replaceChildren(...config.choices.map(c=>new Option(c.label+(c.vision?' · 可读图':' · 文字'),c.model)));
    if(active)picker.value=active.model;
    const count=context.pictures.length;
    $('ai-image-choice').hidden=!count||!active?.vision;
    if(!turns.length)$('ai-images').checked=!!(count&&active?.vision);
    $('ai-info').textContent=active?'使用 '+active.label+' · '+(count&&active.vision?'最多附上 3 张压缩题图。':count?'此模型仅发送文字，题图不会上传。':'只发送文字。'):'还未绑定模型，请先保存自己的 API 密钥。';
    $('ai-send').textContent=context.hasQuestion?'讲解本题':'讲解当前页';
    $('ai-hint').hidden=!context.hasQuestion;
    $('ai-clear').hidden=!turns.length;
    show(active?'chat':'settings');
  }
  async function run(action,payload={},quick=false){
    if(pending||!request)return;
    const ctrl=pending=new AbortController();
    const submit=request;
    state(action==='ask'?'正在思考…':'正在连接…');
    show(action==='ask'?'stop':'loading');
    try{
      if(action==='ask'&&$('ai-images').checked){
        payload.images=await Promise.all(context.pictures.slice(0,3).map(s=>tutorImage(s).catch(()=>{throw Error('picture')})));
      }
      if(ctrl.signal.aborted)return;
      const result=await submit({action,revision:config?.revision??null,...payload},ctrl.signal);
      if(ctrl!==pending)return;
      state('');
      if(action==='ask'){
        const q=payload.question,a=result.answer;
        turns.push({q:q.slice(0,500),a:a.slice(0,1200)});
        turns=turns.slice(-2);
        for(const [msg,who] of [[q,'mine'],[a,'answer']]){
          const el=document.createElement('div');
          el.className='ai-msg '+who;
          el.textContent=msg;
          $('ai-thread').append(el);
        }
        input.value='';
        display();
        $('ai-thread').lastElementChild.scrollIntoView({block:'nearest'});
      }else{
        if(result.revision!==config?.revision)clearHistory();
        config=result;
        display();
        if(action==='save')state('已绑定。此账号在其他设备上也可以直接使用。');
        if(action==='remove')state('已从账号删除。');
      }
    }catch(err){
      if(ctrl!==pending)return;
      state(errors[err.message]||errors.unavailable);
      if(action==='status'||err.message==='changed'||err.message==='auth')show('retry');
      else if(action==='ask')show('chat');
      else show('settings');
    }finally{
      if(ctrl===pending)pending=null;
    }
    if(quick&&config?.model&&!ctrl.signal.aborted)ask();
  }
  function ask(hint=false){
    const question=hint?'只给一个解题提示，先不要说答案。':input.value.trim()||
      (context.hasQuestion?'请讲解这道题的思路和步骤。':'请简要说明这个页面的学习内容和复习建议。');
    run('ask',{question,context:context.text,turns,model:config.model});
  }
  function open(quick=false){
    if(dialog.open)return;
    reset();
    context=tutorContext();
    $('ai-caption').textContent='预览'+context.caption;
    $('ai-context').textContent=context.text;
    $('ai-preview').open=false;
    $('ai-info').textContent='';
    for(const src of context.pictures.slice(0,3)){
      const img=new Image();img.src=src;img.alt='候选题图';
      $('ai-pics').append(img);
    }
    state('');
    show('loading');
    dialog.showModal();
    if(request)run('status',{},quick);
    else if($('account').hidden||location.protocol==='file:')state('请在联网版登录后使用答疑。');
    else{
      state('登录后可使用自己的模型账户提问。日常互动免费。');
      show('login');
    }
  }
  $('ai-login').onclick=()=>{close();$('account').click()};
  $('ai-config').onclick=()=>{
    state('');
    if($('ai-settings').hidden)show('settings');else display();
  };
  $('ai-save').onclick=()=>{
    const key=secret.value.trim();
    if(!/^[\x21-\x7e]{12,512}$/.test(key))return state('请填写有效的 API 密钥。');
    run('save',{model:picker.value,secret:key});
  };
  $('ai-remove').onclick=()=>$('ai-confirm').hidden=false;
  $('ai-cancel').onclick=()=>$('ai-confirm').hidden=true;
  $('ai-delete').onclick=()=>run('remove');
  $('ai-retry').onclick=()=>run('status');
  $('ai-send').onclick=()=>ask();
  $('ai-hint').onclick=()=>ask(true);
  $('ai-clear').onclick=clearHistory;
  input.oninput=()=>$('ai-send').textContent=input.value.trim()?'发送':context.hasQuestion?'讲解本题':'讲解当前页';
  $('ai-stop').onclick=()=>{
    pending?.abort();pending=null;
    state('已停止等待。若服务商已收到请求，仍可能计费。');
    show('chat');
  };
  $('ai-copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(context.text);state('已复制题目文字。')}
    catch{state('请在上方选中文字后手动复制。')}
  };
  $('ai-close').onclick=close;
  dialog.addEventListener('cancel',reset);
  document.addEventListener('click',e=>{if(e.target.closest('#ai-quick'))open(true)});
  window.addEventListener('pagehide',close);
  return {open,bind(fn){close();request=fn}};
})();
