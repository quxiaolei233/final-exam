// 只记住设备上的显示偏好。伙伴只接收答题结果，不读取题目、作答或账号信息。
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
    // 位置按可用空间的比例保存，横竖屏切换时仍能拿到奶龙。
    const dx=width()-pet.offsetWidth,dy=innerHeight-pet.offsetHeight;
    box.style.left=dock?dock.left+'px':pos?clamp(pos.x*dx,dx)+'px':'';
    box.style.top=dock?dock.top+'px':pos?clamp(pos.y*dy,dy)+'px':'';
    box.style.right=box.style.bottom=pos||dock?'auto':'';
    if(pop.hidden)return;
    const r=pet.getBoundingClientRect(),h=pop.offsetHeight,w=pop.offsetWidth;
    pop.style.left=clamp(r.left+r.width/2-w/2,width()-w)+'px';
    pop.style.top=clamp(r.top>h+15?r.top-h-8:r.bottom+8,innerHeight-h)+'px';
  }
  function move(x,y){
    const w=width()-pet.offsetWidth,h=innerHeight-pet.offsetHeight;
    pos={x:clamp(x,w)/Math.max(1,w),y:clamp(y,h)/Math.max(1,h)};
    place();
  }
  function display(){
    box.classList.toggle('mini',mini);
    box.classList.toggle('quiet',quiet);
    pet.setAttribute('aria-label',mini?'唤醒奶龙':'奶龙，点按互动，拖动或用方向键移动');
    control('quiet').textContent=quiet?'恢复鼓励':'安静陪伴';
    control('reset').hidden=!pos;
    place();
  }
  let timer,drag=null,cookies=1,streak=0;
  function close(){
    clearTimeout(timer);
    pop.hidden=menu.hidden=true;
    pet.setAttribute('aria-expanded','false');
    box.classList.remove('awake');
  }
  function say(text,interactive=false){
    if((mini||quiet||drag||!menu.hidden)&&!interactive)return;
    clearTimeout(timer);
    $('pet-line').textContent=text;
    pop.hidden=false;
    menu.hidden=!interactive;
    pet.setAttribute('aria-expanded',String(interactive));
    box.classList.add('awake');
    control('feed').textContent='喂饼干 · '+cookies;
    display();
    if(!interactive)timer=setTimeout(close,2900);
  }
  const pick=lines=>lines[Math.floor(Math.random()*lines.length)];
  $('pet-treat').addEventListener('animationend',e=>e.target.removeAttribute('class'));
  function treat(action){
    const effect=$('pet-treat');
    effect.setAttribute('class',action);
    for(const animation of effect.getAnimations())animation.currentTime=0;
  }
  pet.addEventListener('click',e=>{
    if(e.detail&&dragged)return;
    if(!menu.hidden)return close();
    if(mini){mini=false;savePrefs()}
    say('我是奶龙，陪你一起刷题！',true);
  });
  menu.addEventListener('click',e=>{
    const action=e.target.closest('button')?.dataset.pet;
    if(!action)return;
    if(action==='ask'){close();tutor.open();return}
    if(action==='pat'){
      treat(action);
      say(pick(['好舒服，再摸一下吧！','蹭蹭你，今天也辛苦啦。','呼噜呼噜……差点又睡着了。']),true);
    }
    if(action==='feed'){
      if(!cookies)return say('饼干吃完啦，提交一题就有新饼干。',true);
      cookies--;
      treat(action);
      say(pick(['咔嚓！这块好香。','吃饱了，换我给你加油！']),true);
    }
    if(action==='quiet'){
      quiet=!quiet;
      say(quiet?'我会静静陪着你。':'答题时我会给你加油！',true);
    }
    if(action==='hide'||action==='reset'){
      if(action==='hide')mini=true;
      else pos=null;
      close();display();pet.focus({preventScroll:true});
    }
    savePrefs();
  });
  let dragged=false;
  pet.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return;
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
    move(drag.left+dx,drag.top+dy);
  });
  function drop(e){
    if(e.pointerId!==drag?.id)return;
    drag=null;
    pet.classList.remove('dragging');
    if(dragged)savePrefs();
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])pet.addEventListener(type,drop);
  pet.addEventListener('keydown',e=>{
    const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!step)return;
    e.preventDefault();
    const r=box.getBoundingClientRect();
    move(r.left+step[0]*20,r.top+step[1]*20);display();savePrefs();
  });
  document.addEventListener('pointerdown',e=>{if(!box.contains(e.target))close()});
  // 只响应作答、搜索和提问的输入事件，不读取按键或文本。
  let typeTimer;
  document.addEventListener('input',e=>{
    if(!e.target.matches('#main #response,#lookup,#ai-input')||mini||quiet||drag)return;
    const panel=$('tutor');
    box.classList.toggle('typing',!panel.open);
    panel.classList.toggle('typing',panel.open);
    clearTimeout(typeTimer);
    typeTimer=setTimeout(()=>{box.classList.remove('typing');panel.classList.remove('typing')},650);
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!menu.hidden){close();pet.focus({preventScroll:true})}
  });
  box.addEventListener('focusout',e=>{if(e.relatedTarget&&!box.contains(e.relatedTarget))close()});
  window.addEventListener('resize',layout);
  document.addEventListener('scroll',()=>{if(slot&&!pos)place()},true);
  display();
  return {
    layout,
    answer(correct){
      cookies++;
      streak=correct?streak+1:0;
      if(!correct)say(pick(['咱们看看解析再试试。','这题先收好，晚点再练！']));
      else if(streak>=3)say('连续答对 '+streak+' 题啦！');
      else say(pick(['答对啦！给你一块饼干。','答对了，继续加油！','这道题拿下啦！']));
    },
    finish(){streak=0;say('完成啦，伸个懒腰吧！')}
  };
})();
