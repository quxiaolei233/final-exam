// 墨镜随登录账号同步，其他偏好保留在本设备。互动不读取用户作答。
const companion=(()=>{
  const box=$('companion'),pet=$('pet'),pop=$('pet-pop'),menu=$('pet-menu');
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
  function wear(value){
    glasses=value;
    avatar.wear(value);
    control('cool').setAttribute('aria-pressed',String(value));
    control('cool').textContent=value?'摘墨镜':'戴墨镜';
  }
  function bindGlasses(value,save){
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
    const dock=slot&&!pos?slot.getBoundingClientRect():null;
    box.classList.toggle('docked',!!dock);
    // 位置按可用空间的比例保存，横竖屏切换时仍能拿到流萤。
    const dx=width()-pet.offsetWidth,dy=innerHeight-pet.offsetHeight;
    box.style.left=dock?clamp(dock.left+(dock.width-pet.offsetWidth)/2,dx)+'px':pos?clamp(pos.x*dx,dx)+'px':'';
    box.style.top=dock?clamp(dock.top+(dock.height-pet.offsetHeight)/2,dy)+'px':pos?clamp(pos.y*dy,dy)+'px':'';
    box.style.right=box.style.bottom=pos||dock?'auto':'';
    if(pop.hidden)return;
    const r=pet.getBoundingClientRect();
    const space=Math.max(r.top,innerHeight-r.bottom);
    pop.style.maxHeight=Math.max(132,space-14)+'px';
    const h=pop.offsetHeight,w=pop.offsetWidth;
    pop.style.left=clamp(r.left+r.width/2-w/2,width()-w)+'px';
    pop.style.top=clamp(r.top>=h+13?r.top-h-8:r.bottom+8,innerHeight-h)+'px';
  }
  function move(x,y){
    const w=width()-pet.offsetWidth,h=innerHeight-pet.offsetHeight;
    pos={x:clamp(x,w)/Math.max(1,w),y:clamp(y,h)/Math.max(1,h)};
    place();
  }
  function display(){
    box.classList.toggle('mini',mini);
    box.classList.toggle('quiet',quiet);
    pet.setAttribute('aria-label',mini?'唤醒流萤':'流萤，点按互动，拖动或用方向键移动');
    control('quiet').textContent=quiet?'恢复鼓励':'安静陪伴';
    control('reset').hidden=!pos;
    place();
  }
  let timer,drag=null,burgers=1,streak=0;
  function close(){
    clearTimeout(timer);
    pop.hidden=menu.hidden=true;
    pet.setAttribute('aria-expanded','false');
    if(slot&&!pos)place();
  }
  function say(text,interactive=false){
    if((mini||quiet||drag||!menu.hidden)&&!interactive)return;
    clearTimeout(timer);
    $('pet-line').textContent=text;
    pop.hidden=false;
    menu.hidden=!interactive;
    pet.setAttribute('aria-expanded',String(interactive));
    control('feed').textContent='喂汉堡 · '+burgers;
    display();
    if(!interactive)timer=setTimeout(close,2900);
  }
  const pick=lines=>lines[Math.floor(Math.random()*lines.length)];
  pet.addEventListener('click',e=>{
    if(e.detail&&dragged)return;
    if(!menu.hidden){avatar.idle();return close()}
    if(mini){mini=false;savePrefs()}
    avatar.act('greet');
    say('我是流萤，陪你一起刷题！',true);
  });
  menu.addEventListener('click',e=>{
    const action=e.target.closest('button')?.dataset.pet;
    if(!action)return;
    if(action==='ask'){close();avatar.idle();tutor.open();return}
    if(action==='pat'){
      avatar.act(action);
      say(pick(['好舒服，再摸一下吧！','蹭蹭你，今天也辛苦啦。','呼噜呼噜……差点又睡着了。']),true);
    }
    if(action==='feed'){
      if(!burgers)return say('汉堡吃完啦，提交一题就有新汉堡。',true);
      burgers--;
      avatar.act(action);
      say(pick(['好吃！谢谢你的汉堡。','吃饱了，换我给你加油！']),true);
    }
    if(action==='fire'){
      avatar.act('fire');
      say('小心，恐龙要喷火啦！',true);
    }
    if(action==='cool'){
      wear(!glasses);
      if(saveGlasses)saveGlasses(glasses);
      else try{localStorage.setItem(guestKey,String(glasses))}catch{}
      say(glasses?'墨镜戴好啦！':'摘下墨镜啦。',true);
    }
    if(action==='quiet'){
      quiet=!quiet;avatar.idle();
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
    if(!dragged){close();pet.classList.add('dragging');dragged=true}
    avatar.drag(Math.abs(dx)<10?0:Math.sign(dx));
    move(drag.left+dx,drag.top+dy);
  });
  function drop(e){
    if(e.pointerId!==drag?.id)return;
    drag=null;
    pet.classList.remove('dragging');
    if(dragged){avatar.idle();savePrefs()}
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
    if(e.pointerType==='mouse'&&!drag&&menu.hidden&&!$('dialog').open&&!$('tutor').open)avatar.look(e.clientX);
  });
  document.addEventListener('pointerdown',e=>{
    if(box.contains(e.target))return;
    close();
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
    if(e.key==='Escape'&&!menu.hidden){close();pet.focus({preventScroll:true})}
  });
  box.addEventListener('focusout',e=>{if(e.relatedTarget&&!box.contains(e.relatedTarget))close()});
  window.addEventListener('resize',layout);
  document.addEventListener('scroll',()=>{if(slot&&!pos)place()},true);
  display();
  return {
    layout,showInSearch:avatar.showInSearch,bindGlasses,wear,
    answer(correct){
      burgers++;
      if(!mini&&!quiet&&!drag)avatar.act(correct?'correct':'wrong');
      streak=correct?streak+1:0;
      if(!correct)say(pick(['咱们看看解析再试试。','这题先收好，晚点再练！']));
      else if(streak>=3)say('连续答对 '+streak+' 题啦！');
      else say(pick(['答对啦！奖励一个汉堡。','答对了，继续加油！','这道题拿下啦！']));
    },
    finish(){
      streak=0;
      if(!mini&&!quiet&&!drag)avatar.act('correct');
      say('完成啦，伸个懒腰吧！');
    }
  };
})();
