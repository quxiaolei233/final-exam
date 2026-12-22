// 墨镜随登录账号同步，其他偏好保留在本设备。互动不读取用户作答。
const companion=(()=>{
  const box=$('companion'),pet=$('pet'),pop=$('pet-pop'),menu=$('pet-menu'),panel=$('tutor');
  const key='final-exam.companion.v1';
  const control=name=>menu.querySelector('[data-pet="'+name+'"]');
  let pos=null,mini=false,quiet=false;
  try{
    const prefs=JSON.parse(localStorage.getItem(key));
    if(prefs){
      mini=prefs.mini===true;
      quiet=prefs.quiet===true;
      if(Number.isFinite(prefs.x)&&Number.isFinite(prefs.y))pos={x:prefs.x,y:prefs.y};
    }
  }catch{}
  const avatar=createFirefly(()=>mini||quiet);
  const guestKey=key+'.guest.glasses';
  let glasses=false,saveGlasses=null;
  let burgers=1,streak=0,recent,practice={};
  function note(event){
    recent={event,at:Date.now()};
  }
  // 仅手动聊天时读取快照。动作两分钟后过期，按键、坐标、题号和作答均不记录。
  function snapshot(message){
    const pet={glasses,quiet,burgers,streak};
    if(recent&&Date.now()-recent.at<120000)pet.recent=recent.event;
    if(/进度|多少道?题|几道?题|做了几|答了几|哪一?门|什么课|什么科|刷了几|课程|科目|战绩/.test(message))Object.assign(pet,practice);
    return pet;
  }
  function wear(value){
    if(glasses!==value&&['wear','remove'].includes(recent?.event))recent=undefined;
    glasses=value;
    avatar.wear(value);
    control('cool').setAttribute('aria-pressed',String(value));
    control('cool').textContent=value?'摘墨镜':'戴墨镜';
  }
  function bindGlasses(value,save){
    burgers=1;
    streak=0;
    recent=undefined;
    control('feed').textContent='喂汉堡 · '+burgers;
    saveGlasses=save;
    if(!save){
      value=false;
      try{value=localStorage.getItem(guestKey)==='true'}catch{}
    }
    wear(value);
  }
  bindGlasses();
  function savePrefs(){
    try{localStorage.setItem(key,JSON.stringify({mini,quiet,...pos}))}catch{}
  }
  const clamp=(n,max)=>Math.max(5,Math.min(n,max-5));
  const width=()=>document.documentElement.clientWidth;
  let slot=null;
  function layout(){
    slot=[...document.querySelectorAll('.pet-slot')].find(el=>el.offsetWidth);
    place();
  }
  function place(){
    // 默认位置答疑时复用答题卡一栏，手动拖动后以用户选择的位置为准。
    box.classList.toggle('reading',!panel.hidden&&!pos&&width()>800&&!!$('sheet'));
    const dock=slot&&!pos?slot.getBoundingClientRect():null;
    box.classList.toggle('docked',!!dock);
    // 位置按可用空间的比例保存，横竖屏切换时仍能拿到流萤。
    const dx=width()-pet.offsetWidth,dy=innerHeight-pet.offsetHeight;
    box.style.left=dock?clamp(dock.left+(dock.width-pet.offsetWidth)/2,dx)+'px':pos?clamp(pos.x*dx,dx)+'px':'';
    box.style.top=dock?clamp(dock.top+(dock.height-pet.offsetHeight)/2,dy)+'px':pos?clamp(pos.y*dy,dy)+'px':'';
    box.style.right=box.style.bottom=pos||dock?'auto':'';
    if(pop.hidden)return;
    const r=pet.getBoundingClientRect();
    if(!panel.hidden)return placeTutor(r);
    const space=Math.max(r.top,innerHeight-r.bottom);
    pop.style.maxHeight=Math.max(132,space-14)+'px';
    const h=pop.offsetHeight,w=pop.offsetWidth;
    pop.style.left=clamp(r.left+r.width/2-w/2,width()-w)+'px';
    pop.style.top=clamp(r.top>=h+13?r.top-h-8:r.bottom+8,innerHeight-h)+'px';
  }
  function placeTutor(r){
    // 桌面沿用伙伴气泡的锚点。窄屏答题时靠下放置，给题干留出独立的滚动空间。
    const view=window.visualViewport,top=view?.offsetTop??0,height=view?.height??innerHeight;
    const bottom=top+height,edge=width(),small=edge<=800;
    const paper=document.querySelector('main .grid > article');
    const keyboard=height<innerHeight*.78;
    const lower=small&&((slot&&!pos)||keyboard);
    const room=paper&&!pos&&!small?edge-paper.getBoundingClientRect().right-20:360;
    const w=Math.min(360,edge-20,Math.max(286,room));
    const above=r.top-top-10,below=bottom-r.bottom-10;
    const side=!lower&&!box.classList.contains('reading')&&Math.max(above,below)<300&&Math.max(r.left,edge-r.right)>w+20;
    const available=lower||side?height:Math.max(above,below);
    const limit=Math.min(548,height*(keyboard ? .88 : small ? .455 : .68));
    pop.style.width=w+'px';
    pop.style.maxHeight='none';
    const maxHeight=Math.max(110,Math.min(available-10,Math.max(270,limit)));
    panel.classList.toggle('short',maxHeight<255);
    pop.style.setProperty('--tutor-max',maxHeight+'px');
    const h=pop.offsetHeight;
    let x=lower?edge-w-10:r.left+r.width/2-w/2;
    let y=lower?bottom-h-10:above>=below?r.top-h-8:r.bottom+8;
    if(side){
      x=r.left>w+20?r.left-w-10:r.right+10;
      y=r.top+(r.height-h)/2;
    }
    if(box.classList.contains('reading')&&paper){
      const left=paper.getBoundingClientRect().right+12;
      x=Math.max(left,Math.min(x,edge-w-16));
    }
    pop.style.left=clamp(x,edge-w)+'px';
    pop.style.top=top+clamp(y-top,height-h)+'px';
  }
  function move(x,y){
    const w=width()-pet.offsetWidth,h=innerHeight-pet.offsetHeight;
    pos={x:clamp(x,w)/Math.max(1,w),y:clamp(y,h)/Math.max(1,h)};
    place();
  }
  function display(){
    box.classList.toggle('mini',mini);
    control('quiet').setAttribute('aria-pressed',String(quiet));
    pet.setAttribute('aria-label',mini?'唤醒流萤':'流萤，点按互动，拖动或用方向键移动');
    control('quiet').textContent=quiet?'恢复鼓励':'安静陪伴';
    control('reset').hidden=!pos;
    place();
  }
  let timer,drag=null,hovered=false,leaveTimer;
  function close(){
    clearTimeout(leaveTimer);
    clearTimeout(timer);
    hovered=false;
    panel.hidden=true;
    box.classList.remove('answering','reading');
    pop.style.width='';
    $('pet-line').hidden=false;
    pop.hidden=menu.hidden=true;
    pet.setAttribute('aria-expanded','false');
    if(slot&&!pos)place();
  }
  function say(text,interactive=false){
    if(!panel.hidden||((mini||quiet||drag||!menu.hidden)&&!interactive))return;
    clearTimeout(timer);
    $('pet-line').textContent=text;
    pop.hidden=false;
    menu.hidden=!interactive;
    pet.setAttribute('aria-expanded',String(interactive));
    control('ask').textContent=tutor.active?'继续答疑':'AI 聊天与答疑';
    control('feed').textContent='喂汉堡 · '+burgers;
    display();
    if(!interactive)timer=setTimeout(close,2900);
  }
  const pick=lines=>lines[Math.floor(Math.random()*lines.length)];
  function greet(){
    avatar.act('greet');
    say('我是流萤，陪你一起刷题！',true);
  }
  function showTutor(){
    clearTimeout(timer);
    clearTimeout(leaveTimer);
    hovered=false;
    menu.hidden=$('pet-line').hidden=true;
    pop.hidden=panel.hidden=false;
    box.classList.add('answering');
    pet.setAttribute('aria-expanded','true');
    avatar.idle();
    place();
    if(slot&&!pos&&width()<=800){
      const paper=document.querySelector('main .paper');
      const keep=slot.closest('.mobileBar')?.offsetHeight||80;
      if(paper&&paper.getBoundingClientRect().top>keep+24){
        window.scrollBy(0,paper.getBoundingClientRect().top-keep-12);
        place();
      }
    }
  }
  function hideTutor(back=false){
    close();
    if(back&&!mini)greet();
  }
  // 菜单和人物之间有一小段空隙。等光标移入气泡后再决定是否收起。
  pet.addEventListener('pointerenter',e=>{
    clearTimeout(leaveTimer);
    if(e.pointerType!=='mouse'||e.buttons||mini||drag||!menu.hidden||!panel.hidden||$('dialog').open)return;
    hovered=true;
    greet();
  });
  pop.addEventListener('pointerenter',()=>clearTimeout(leaveTimer));
  box.addEventListener('pointerleave',()=>{
    if(hovered)leaveTimer=setTimeout(()=>{if(hovered)close()},350);
  });
  pet.addEventListener('click',e=>{
    if(e.detail&&dragged)return;
    if(!panel.hidden)return tutor.fold(true);
    if(hovered){hovered=false;return}
    if(!menu.hidden){avatar.idle();return close()}
    if(mini){mini=false;savePrefs()}
    greet();
  });
  menu.addEventListener('click',e=>{
    const action=e.target.closest('button')?.dataset.pet;
    if(!action)return;
    if(action==='ask'){tutor.open();return}
    hovered=false;
    if(action==='pat'){
      note('pat');
      avatar.act(action);
      say(pick(['好舒服，再摸一下吧！','蹭蹭你，今天也辛苦啦。','呼噜呼噜……差点又睡着了。']),true);
    }
    if(action==='feed'){
      if(!burgers)return say('汉堡吃完啦，提交一题就有新汉堡。',true);
      burgers--;
      note('feed');
      avatar.act(action);
      say(pick(['好吃！谢谢你的汉堡。','吃饱了，换我给你加油！']),true);
    }
    if(action==='fire'){
      note('fire');
      avatar.act('fire');
      say('小心，恐龙要喷火啦！',true);
    }
    if(action==='cool'){
      wear(!glasses);
      note(glasses?'wear':'remove');
      if(saveGlasses)saveGlasses(glasses);
      else try{localStorage.setItem(guestKey,String(glasses))}catch{}
      say(glasses?'墨镜戴好啦！':'摘下墨镜啦。',true);
    }
    if(action==='quiet'){
      quiet=!quiet;avatar.idle();
      note(quiet?'quiet':'resume');
      say(quiet?'我会静静陪着你。':'答题时我会给你加油！',true);
    }
    if(action==='hide'||action==='reset'){
      if(action==='hide')mini=true;
      else pos=null;
      close();avatar.idle();display();pet.focus({preventScroll:true});
    }
    savePrefs();
  });
  let dragged=false;
  pet.addEventListener('dragstart',e=>e.preventDefault());
  pet.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return;
    if(e.pointerType==='mouse')e.preventDefault();
    const r=box.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top};
    dragged=false;
    pet.setPointerCapture(e.pointerId);
  });
  pet.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!dragged&&Math.hypot(dx,dy)<5)return;
    if(!dragged){if(panel.hidden)close();pet.classList.add('dragging');dragged=true}
    avatar.drag(Math.abs(dx)<10?0:Math.sign(dx));
    move(drag.left+dx,drag.top+dy);
  });
  function drop(e){
    if(e.pointerId!==drag?.id)return;
    drag=null;
    pet.classList.remove('dragging');
    if(dragged){note('drag');avatar.idle();savePrefs()}
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])pet.addEventListener(type,drop);
  pet.addEventListener('keydown',e=>{
    const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!step)return;
    e.preventDefault();
    const r=box.getBoundingClientRect();
    move(r.left+step[0]*20,r.top+step[1]*20);display();savePrefs();
  });
  document.addEventListener('pointermove',e=>{
    if(e.pointerType==='mouse'&&!drag&&menu.hidden&&!$('dialog').open&&panel.hidden)avatar.look(e.clientX);
  });
  document.addEventListener('pointerdown',e=>{
    if(box.contains(e.target))return;
    if(panel.hidden)close();
    if(!quiet&&!mini&&!drag&&e.target.closest('main button,main .option'))avatar.act('click');
  });
  // 仅在页面本身获得焦点时显示模型自带的按键气泡，输入框中始终只做匿名敲键动作。
  document.addEventListener('keydown',e=>{
    if(drag||!menu.hidden||e.repeat||e.isComposing||e.metaKey||
       (e.altKey&&e.code!=='AltLeft')||(e.ctrlKey&&e.code!=='ControlLeft')||
       (e.target!==document.body&&e.target!==$('main')))return;
    if(/^(Key[A-Z]|Digit[0-9]|Space|Enter|ShiftLeft|AltLeft|ControlLeft)$/.test(e.code))avatar.type(e.code);
  });
  // 只响应作答、搜索和提问的输入事件，不读取按键或文本。
  document.addEventListener('input',e=>{
    if(!e.target.matches('#main #response,#lookup,#ai-input')||mini||quiet||drag)return;
    avatar.type();
  });
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||$('dialog').open)return;
    if(!panel.hidden)tutor.fold();
    else if(!menu.hidden){close();pet.focus({preventScroll:true})}
  });
  box.addEventListener('focusout',e=>{if(panel.hidden&&e.relatedTarget&&!box.contains(e.relatedTarget))close()});
  window.addEventListener('resize',layout);
  const adjust=()=>{if(!panel.hidden)place()};
  new ResizeObserver(adjust).observe(panel);
  window.visualViewport?.addEventListener('resize',adjust);
  window.visualViewport?.addEventListener('scroll',adjust);
  document.addEventListener('scroll',()=>{if(slot&&!pos)place()});
  display();
  return {
    layout,showTutor,hideTutor,showInSearch:avatar.showInSearch,bindGlasses,wear,snapshot,
    progress(course,done){practice={course,done}},
    answer(correct){
      burgers++;
      note(correct?'right':'wrong');
      if(!mini&&!quiet&&!drag)avatar.act(correct?'correct':'wrong');
      streak=correct?streak+1:0;
      if(!correct)say(pick(['咱们看看解析再试试。','这题先收好，晚点再练！']));
      else if(streak>=3)say('连续答对 '+streak+' 题啦！');
      else say(pick(['答对啦！奖励一个汉堡。','答对了，继续加油！','这道题拿下啦！']));
    },
    finish(){
      streak=0;
      note('finish');
      if(!mini&&!quiet&&!drag)avatar.act('correct');
      say('完成啦，伸个懒腰吧！');
    }
  };
})();
