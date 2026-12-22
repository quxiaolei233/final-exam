// 只取当前题面，不遍历整页、答案区、账号信息或用户输入框。
function tutorContext(){
  const question=document.querySelector('#stem');
  const entry=[...document.querySelectorAll('.entry')].find(el=>{
    const r=el.getBoundingClientRect();
    return r.bottom>70&&r.top<innerHeight;
  });
  const stem=question||entry?.querySelector('.question');
  const title=document.querySelector('main h1')?.textContent||'期末自测';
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
    id:stem.closest('[data-question-id]')?.dataset.questionId,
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
  const panel=$('tutor'),body=panel.querySelector('.tutor-body');
  const secret=$('ai-key'),input=$('ai-input'),picker=$('ai-model');
  $('ai-back').innerHTML=icon('prev');
  $('ai-close').innerHTML=icon('x');
  const errors={
    auth:'请重新登录后再试。',key:'服务商拒绝了密钥，请在模型设置里更换。',
    model:'请核对模型 ID、接口兼容性和读图能力，或关闭附图后重试。',
    invalid:'请检查模型、密钥或输入长度。',quota:'模型账户余额不足或超出服务商限额。',
    limited:'已达到提问上限，每分钟 6 次，每天 60 次。',provider:'模型暂时无法回答，请稍后再试。',
    changed:'账号的密钥已变更，请重新连接。',picture:'题图压缩失败，可以取消附图后再试。',
    storage:'密钥服务尚未就绪，请联系站点管理员。',timeout:'请求超时，服务商可能已经计费。',
    unavailable:'无法连接答疑服务，请检查网络或联系站点管理员。',missing:'站点尚未部署答疑服务，仍可复制题目。'
  };
  let request=null,context=null,config=null,chatTurns=[],studyTurns=[],pending=null;
  function clearHistory(){
    chatTurns=[];
    studyTurns=[];
    $('ai-thread').replaceChildren();
    $('ai-clear').hidden=true;
  }
  function state(text){
    $('ai-state').textContent=text;
    if(text&&!panel.hidden)body.scrollTop=$('ai-state').offsetTop-8;
  }
  function reset(){
    pending?.abort();
    pending=null;
    input.value=secret.value='';
    clearHistory();
    $('ai-pics').replaceChildren();
    $('ai-context').textContent='';
    context=config=null;
  }
  function fold(back=false){
    secret.value='';
    companion.hideTutor(back);
    const target=back?document.querySelector('[data-pet=ask]'):$('pet');
    target.focus({preventScroll:true});
  }
  function close(){
    if(!panel.hidden)fold();
    reset();
    document.querySelector('[data-pet=ask]').textContent='AI 聊天与答疑';
  }
  function show(view){
    for(const id of ['settings','chat','login','retry','stop'])$('ai-'+id).hidden=id!==view;
    $('ai-config').hidden=!config||!config.model||!['settings','chat'].includes(view);
    $('ai-config').textContent=view==='settings'?'返回提问':'模型设置';
    $('ai-confirm').hidden=true;
    $('ai-remove').hidden=!config?.model;
    $('ai-info').hidden=view==='settings'&&!!config?.model;
    $('ai-thread').hidden=view==='settings';
    if(view!=='settings')secret.value='';
  }
  const service=$('ai-provider'),vision=$('ai-vision'),custom=$('ai-custom');
  const validModel=id=>/^[A-Za-z0-9][A-Za-z0-9_.:/@-]{0,79}$/.test(id)&&
    !/^(sk-|AIza)|\/\/|\.\./i.test(id);
  function preset(){
    return config.choices.find(c=>c.provider===service.value&&c.model===picker.value.trim());
  }
  function updateLabel(){
    const host=config.services.find(s=>s.id===service.value);
    const model=picker.value.trim();
    if(!config.model)$('ai-info').textContent=service.value==='deepseek'&&model==='deepseek-flash'?
      '默认使用 DeepSeek 官方服务，只需填写密钥。':'请填写'+host.name+'提供的模型 ID 和密钥。';
    $('ai-label').textContent=preset()?.label||(validModel(model)?model:'填写模型 ID');
    $('ai-host').textContent=host.host+(vision.checked?' · 可读图':' · 文字');
    const reuse=config.provider===service.value&&config.model;
    secret.placeholder=reuse?'留空沿用当前密钥':'粘贴'+host.name+'的 API 密钥';
    $('ai-save').textContent=config.model?'保存设置':'加密保存';
  }
  function configure(provider,model,images){
    if(service.value!==provider)secret.value='';
    service.value=provider;
    const suggestions=config.choices.filter(c=>c.provider===provider);
    $('ai-presets').replaceChildren(...suggestions.map(c=>new Option(c.label,c.model)));
    picker.value=model??suggestions[0]?.model??'';
    vision.checked=images??preset()?.vision??false;
    updateLabel();
  }
  service.onchange=()=>{
    state('');
    secret.value='';
    const same=service.value===config.provider;
    configure(service.value,same?config.model:null,same?config.vision:null);
  };
  picker.oninput=()=>{
    state('');
    vision.checked=preset()?.vision??false;
    updateLabel();
  };
  vision.onchange=updateLabel;
  secret.oninput=()=>state('');
  $('ai-default').onclick=()=>{state('');configure('deepseek','deepseek-flash',true)};
  custom.ontoggle=()=>custom.querySelector('summary span:last-child').textContent=custom.open?'收起':'更换模型';
  function composer(){
    const typed=!!input.value.trim();
    $('ai-send').textContent=typed?'聊天':context.hasQuestion?'讲解本题':'讲解当前页';
    $('ai-send').title=typed?'只聊消息，不附题面和图片':'附上当前学习资料';
    $('ai-hint').hidden=typed||!context.hasQuestion;
    $('ai-related').hidden=!typed;
    $('ai-related').textContent=context.hasQuestion?'问本题':'问本页';
    $('ai-related').title='附上当前学习资料并提问';
  }
  function display(){
    service.replaceChildren(...config.services.map(s=>new Option(s.name,s.id)));
    configure(config.provider??'deepseek',config.model,config.vision??undefined);
    custom.open=false;
    const active=!!config.model;
    const count=context.pictures.length;
    $('ai-image-choice').hidden=!count||!active||!config.vision;
    if(active)$('ai-info').textContent=$('ai-label').textContent+' · 消息计费'+(count&&!config.vision?' · 仅文字':'')+
      '\n聊天不附题面，追问请点「'+(context.hasQuestion?'问本题':'问本页')+'」。';
    composer();
    $('ai-clear').hidden=!chatTurns.length&&!studyTurns.length;
    show(active?'chat':'settings');
  }
  async function run(action,payload={},quick=false){
    if(pending||!request)return;
    const ctrl=pending=new AbortController();
    const submit=request,requestedContext=context;
    // 与模型请求并行加载。即使静态资源暂时不可用，也保留可读的回答。
    const renderer=action==='ask'?import(document.body.classList.contains('catalog')?
      './answer.js':'../answer.js').catch(()=>null):null;
    show(action==='ask'?'stop':'loading');
    state(action==='ask'?'正在思考…':'正在连接…');
    try{
      if(action==='ask'&&payload.intent!=='chat'&&config.vision&&context.pictures.length&&$('ai-images').checked){
        payload.images=await Promise.all(context.pictures.slice(0,3).map(s=>tutorImage(s).catch(()=>{throw Error('picture')})));
      }
      if(ctrl.signal.aborted)return;
      const result=await submit({action,revision:config?.revision??null,...payload},ctrl.signal);
      if(ctrl!==pending)return;
      state('');
      if(action==='ask'){
        const q=payload.question,a=result.answer;
        const format=await renderer;
        if(ctrl!==pending)return;
        // 两种消息同屏展示，发给服务商的上下文严格隔离。
        const chat=payload.intent==='chat';
        if(chat)chatTurns=[...chatTurns,{q:q.slice(0,160),a:a.slice(0,180)}].slice(-2);
        else studyTurns=[{q:q.slice(0,160),a:a.slice(0,450)}];
        for(const [msg,who] of [[q,'mine'],[a,'answer']]){
          const el=document.createElement('div');
          el.className='ai-msg '+who;
          if(who==='answer'&&format){
            try{format.renderAnswer(el,msg)}catch{el.textContent=msg}
          }else el.textContent=msg;
          if(who==='mine'&&payload.intent==='follow'){
            const tag=document.createElement('small');
            tag.textContent=context.hasQuestion?'本题':'本页';
            el.prepend(tag);
          }
          $('ai-thread').append(el);
        }
        if(['chat','follow'].includes(payload.intent))input.value='';
        display();
        body.scrollTop=$('ai-thread').lastElementChild.offsetTop-10;
      }else{
        if(result.revision!==config?.revision)clearHistory();
        config={...result,vision:result.model?result.vision:undefined};
        $('ai-images').checked=!!(context.pictures.length&&config.vision);
        display();
        if(action==='save')state('设置已同步。首次提问时将连接服务商。');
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
    if(quick&&config?.model&&context===requestedContext&&!ctrl.signal.aborted)ask('explain');
  }
  function ask(intent){
    const question=({hint:'只给提示',explain:'讲解本题',page:'讲解当前页'})[intent]||input.value.trim();
    if(!question)return;
    const payload={intent,question,provider:config.provider,model:config.model};
    if(intent==='chat'){
      payload.pet=companion.snapshot(question);
      payload.turns=chatTurns;
    }else{
      payload.context=context.text;
      payload.turns=intent==='follow'?studyTurns:[];
    }
    run('ask',payload);
  }
  function preview(next){
    context=next;
    $('ai-images').checked=!!(context.pictures.length&&config?.vision);
    body.scrollTop=0;
    $('ai-caption').textContent='预览'+context.caption;
    $('ai-context').textContent=context.text;
    $('ai-preview').open=false;
    $('ai-pics').replaceChildren();
    for(const src of context.pictures.slice(0,3)){
      const img=new Image();img.src=src;img.alt='候选题图';
      $('ai-pics').append(img);
    }
  }
  // 选答案、标记或提交不会打断追问。换题时隔离旧题历史，绝不自动提问。
  function refreshContext(){
    if(!context)return;
    const next=tutorContext();
    if(next.id===context.id&&next.text===context.text)return;
    if(!$('ai-stop').hidden){pending?.abort();pending=null}
    input.value='';
    clearHistory();
    preview(next);
    if(config?.model&&$('ai-settings').hidden&&!pending){
      state('');
      display();
    }
  }
  function open(quick=false){
    const resume=!!context;
    if(resume)refreshContext();
    else{
      preview(tutorContext());
      $('ai-info').textContent='';
      state('');
      show('loading');
    }
    companion.showTutor();
    $('tutor-title').focus({preventScroll:true});
    if(resume){
      if(quick&&!$('ai-chat').hidden)ask('explain');
      return;
    }
    if(request)run('status',{},quick);
    else if($('account').hidden||location.protocol==='file:')state('请在联网版登录后使用答疑。');
    else{
      state('登录后可使用自己的模型聊天、讲题。摸头、喂食等互动免费。');
      show('login');
    }
  }
  $('ai-login').onclick=()=>{close();$('account').click()};
  $('ai-config').onclick=()=>{
    state('');
    if($('ai-settings').hidden)show('settings');else display();
    body.scrollTop=0;
  };
  $('ai-save').onclick=()=>{
    const key=secret.value.trim(),model=picker.value.trim();
    if(!validModel(model)||model===key){
      custom.open=true;
      picker.focus();
      return state('请填写有效的模型 ID，请勿填写网址或密钥。');
    }
    if(!key&&config.provider!==service.value)return state('请填写所选服务商的 API 密钥。');
    if(key&&!/^[\x21-\x7e]{12,512}$/.test(key))return state('请填写有效的 API 密钥。');
    run('save',{provider:service.value,model,vision:vision.checked,...(key?{secret:key}:{})});
  };
  $('ai-remove').onclick=()=>$('ai-confirm').hidden=false;
  $('ai-cancel').onclick=()=>$('ai-confirm').hidden=true;
  $('ai-delete').onclick=()=>run('remove');
  $('ai-retry').onclick=()=>run('status');
  $('ai-send').onclick=()=>ask(input.value.trim()?'chat':context.hasQuestion?'explain':'page');
  $('ai-hint').onclick=()=>ask('hint');
  $('ai-related').onclick=()=>ask('follow');
  $('ai-clear').onclick=clearHistory;
  input.oninput=composer;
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
  $('ai-minimize').onclick=()=>fold();
  $('ai-back').onclick=()=>fold(true);
  document.addEventListener('click',e=>{if(e.target.closest('#ai-quick'))open(true)});
  window.addEventListener('pagehide',close);
  return {open,fold,refreshContext,get active(){return !!context},bind(fn){close();request=fn}};
})();
