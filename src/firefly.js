// 用原 Live2D 模型渲染的透明帧，同步显示在桌面、搜索和答疑窗口。
// 每个动作只需一个计时器。页面不可见时停止，兼容系统的减少动态效果设置。
function createFirefly(isQuiet){
  const {cols,rows,frames:f}={{frames}};
  const atlas=$('firefly-atlas'),glasses=$('firefly-glasses'),primary=$('pet').querySelector('canvas');
  let worn=false;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const rest=f.idle[0];
  let timer,frame=rest,motion='idle',typed=0,gaze=0;
  function paint(canvas){
    if(!canvas||!atlas.naturalWidth)return;
    const w=atlas.naturalWidth/cols,h=atlas.naturalHeight/rows;
    if(canvas.width!==w||canvas.height!==h){
      canvas.width=w;canvas.height=h;
    }
    canvas.dataset.motion=motion;
    const ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(atlas,frame%cols*w,Math.floor(frame/cols)*h,w,h,0,0,w,h);
    // 与原模型逐帧对齐的眼镜图层，包围盒左上角在画布的 (71,98)。
    if(worn&&glasses.naturalWidth){
      const gw=glasses.naturalWidth/cols,gh=glasses.naturalHeight/rows;
      ctx.drawImage(glasses,frame%cols*gw,Math.floor(frame/cols)*gh,gw,gh,71,98,gw,gh);
    }
  }
  function show(name,index){
    motion=name;frame=index;
    paint(primary);
    paint($('ai-buddy'));
    paint($('search-buddy'));
  }
  function play(name,steps,next=idle){
    clearTimeout(timer);
    let i=0;
    function advance(){
      if(i>=steps.length){next();return}
      const [pose,ms]=steps[i++];
      show(name,pose);
      timer=setTimeout(advance,ms);
    }
    advance();
  }
  const timed=(poses,ms)=>poses.map(p=>[p,ms]);
  const back=poses=>poses.slice(0,-1).reverse();
  function idle(){
    clearTimeout(timer);
    gaze=0;
    if(isQuiet()||reduced.matches||document.hidden)return show('idle',rest);
    const breath=f.idle.concat(back(f.idle));
    const blink=f.blink.concat(back(f.blink));
    play('idle',[...timed(breath,270),[rest,400+Math.random()*1800],...timed(blink,44)]);
  }
  function act(name){
    const poses=f[name];
    if(reduced.matches){
      const still={feed:0,fire:6}[name]??poses.length-1;
      return play(name,[[poses[still],name==='click'?160:1300]]);
    }
    if(name==='fire')return play(name,timed(poses,83));
    if(name==='feed'){
      const [lift,bite,hold,swallow,up,down,smile]=poses;
      return play(name,[[lift,260],[bite,160],[hold,180],[swallow,170],
        ...timed([up,down,up,down,up],150),[smile,370]]);
    }
    const ms=name==='click'?62:55;
    const hold={click:80,correct:1500,wrong:1450,pat:1000,greet:850}[name];
    play(name,[...timed(poses,ms),[poses.at(-1),hold],...timed(back(poses),ms)]);
  }
  function type(code){
    if(isQuiet())return;
    const pose=code&&Object.hasOwn(f,code)?f[code][0]:f.type[typed++%f.type.length];
    play('type',[[pose,190]]);
  }
  function drag(direction){
    clearTimeout(timer);
    const pose=f.drag[reduced.matches?1:1+direction];
    if(pose!==frame)show('drag',pose);
  }
  function look(x){
    if(isQuiet()||reduced.matches||!['idle','look'].includes(motion))return;
    const direction=Math.max(-4,Math.min(4,Math.round((x/innerWidth-.5)*8)));
    if(direction===gaze)return;
    const path=[...f.look.slice(0,4),rest,...f.look.slice(4)];
    const steps=[];
    while(gaze!==direction){
      gaze+=Math.sign(direction-gaze);
      steps.push([path[gaze+4],40]);
    }
    steps.at(-1)[1]=780;
    play('look',steps,direction?()=>look(innerWidth/2):idle);
  }
  function showInSearch(){
    const canvas=document.createElement('canvas');
    canvas.className='firefly';
    canvas.id='search-buddy';
    canvas.setAttribute('aria-hidden','true');
    $('dialog-title').after(canvas);
    paint(canvas);
  }
  function wear(value){
    worn=value;
    show(motion,frame);
  }
  for(const image of [atlas,glasses])image.addEventListener('load',()=>show(motion,frame));
  document.addEventListener('visibilitychange',idle);
  reduced.addEventListener('change',idle);
  idle();
  return {act,type,idle,drag,look,showInSearch,wear};
}
