const course='microelectronic-devices-2026-autumn';
const tabs=[['chapter','book','章节练习'],['finals','paper','综合测验'],['exam','shuffle','模拟考试'],['review','archive','错题集']];
const home=()=>show('chapter','list');
const units={}, papers=[];
// 题库内容不适用网站代码的 MIT 许可证。题号 M卷号-题序沿用原归档编号。
const bank={{bank}}.concat({{mos}});
const topics=[
  '原子结构与能带','态密度与费米分布','硅的掺杂','PN 结与耗尽区',
  '少数载流子与电流','二极管整流','二极管的偏置与电流','结电容与小信号模型',
  '太阳能电池','金属与半导体接触','双极型晶体管','BJT 工作模式与穿通',
  '发射效率与开关特性','BJT 模型与频率响应','MOS 结构与平带电压','MOS 电容与 C–V 曲线',
  'CCD 与图像传感器','MOSFET 偏置与阈值','MOSFET 电流特性','亚阈值特性与器件比较',
  '电场与迁移率','速度饱和','摩尔定律与工艺节点','短沟道效应与反相器',
  '源漏工程与器件缩放','SOI 与隧穿晶体管'
];
const sets=[
  ...topics.map((name,i)=>['C'+(i+1),'第 '+(i+1)+' 章',name]),
  ...[1,3,7,9,11,13,15,17,19,21,23,25].map((i,j)=>['X'+i,'第 '+i+'–'+(i+1)+' 章',
    ['能带与载流子','掺杂与 PN 结','二极管特性','光电器件与接触','BJT 工作模式','BJT 等效模型',
     'MOS 电容','CCD 与 MOSFET','沟道电荷与工作区','迁移率与饱和电流','器件缩放','SOI 与隧穿器件'][j]]),
  ['Q53','课堂测验 1','费米分布与掺杂'],['Q21','课堂测验 2','PN 结'],
  ['Q2','课堂测验 3','MOS 电容'],['Q1','课堂测验 4','MOSFET'],
  ['MOS','','MOS 与 MOSFET 专练']
];
const paperNames=Object.fromEntries(sets.map(([k,n,name])=>[k,n?n+' · '+name:name]));
const sectionFor=key=>isPaper(key)?(key.startsWith('C')?'chapter':'finals'):key;
const scoreKinds=['单选','多选','填空','问答'];
const mockPool=bank.filter(q=>q.options.length);
const blueprint=[['单选',20,1],['多选',10,2]];
// 只有构建时校验过的题面、选项和图表带有排版，用户输入始终经 esc 转义。
const richText=text=>text.replaceAll('<img ','<img alt="题图" loading="lazy" ');
// 联题在原卷中共用题图、已知条件或选项。单独抽到、重练时也要看得到。
const shared={
  'M71-2':'M71-1','M68-2':'M68-1','M68-3':'M68-1','M56-5':'M56-4','M56-6':'M56-4',
  'M54-3':'M54-2','M54-6':'M54-5','M47-2':'M47-1','M47-4':'M47-3','M47-5':'M47-3','M42-3':'M42-2'
};
// 题干也给出完整读数。图按标注值绘制，重练或抽到单题时无需依赖原卷。
function outputCurve(id){
  const classic=id==='MOS-2';
  const label=classic?'X 点为 1.5 V、4 A，2.5 V 开始饱和':'A 点为 1.5 V、5.0 A，B 点为 2.5 V、5.2 A';
  return `<svg class="iv" viewBox="0 0 348 172" role="img" aria-label="输出特性曲线，${label}">
    <path class="axis" d="M38 15V138H314"/>
    <text x="8" y="16">I<tspan dy="4" font-size="10">D</tspan></text>
    <text x="8" y="35">(A)</text><text x="28" y="155">0</text>
    <text x="342" y="157" text-anchor="end">V<tspan dy="4" font-size="10">DS</tspan><tspan dy="-4"> (V)</tspan></text>
    <g text-anchor="middle">
      <text x="158" y="157">1.5</text><text x="238" y="157">2.5</text>
      ${classic?`
        <path class="guide" d="M38 54H158V138M238 38V138"/>
        <path class="line" d="M38 138Q138 38 238 38H307"/>
        <circle cx="158" cy="54" r="4"/><circle cx="238" cy="38" r="4"/>
        <text x="131" y="42">X · 4 A</text><text x="239" y="25">饱和起点</text>`:`
        <path class="guide" d="M158 33V138M238 28.8V138"/>
        <path class="line" d="M38 138C58 47 93 36.4 158 33L306 25.23"/>
        <circle cx="158" cy="33" r="4"/><circle cx="238" cy="28.8" r="4"/>
        <text x="139" y="21">A · 5.0 A</text><text x="251" y="17">B · 5.2 A</text>`}
    </g>
  </svg>`;
}
function stemFor(q){
  let text=q.stem;
  if(q.id==='MOS-2'||q.id==='MOS-3')return richText(text)+outputCurve(q.id);
  // 还原原题输入示例中丢失的指数格式，保留数据文件中的原文。
  if(q.id==='M72-1')text=text.replaceAll('*1021','*10<sup>21</sup>').replace('</sup>respectively','</sup> respectively');
  if(q.id==='M65-1')text=text.replace('*1016','*10<sup>16</sup>');
  const prev=byId.get(shared[q.id]);
  if(!prev)return richText(text);
  const cut={
    'M71-1':' Please indicate the location of fermi level below.',
    'M68-1':', for a material with larger bandgap but all other properties remain the same.',
    'M56-4':'At point A above E<sub>Cp</sub>',
    'M54-2':'<p>What is the density','M54-5':'<p>(1) To give',
    'M47-1':'<p>Is it a P+/N','M47-3':'<p>Which figure has','M42-2':'<p>Check the box'
  }[prev.id];
  const material=prev.id==='M71-1'?prev.stem.replace(cut,''):
    prev.id==='M68-1'?prev.stem.replace(cut,'.'):prev.stem.split(cut)[0];
  const options=prev.id==='M56-4'?prev.options.map((v,i)=>`<div>${letters(prev)[i]}. ${richText(v)}</div>`).join(''):'';
  return `<div class="material"><b>共用题干 · ${prev.id}</b>${richText(material)}${options}</div>${richText(text)}`;
}
const sourceFor=q=>[paperNames[q.unit],esc(q.title),'卷内第 '+q.id.split('-')[1]+' 题'];
const afterSubmit=q=>q.unit==='MOS'?'按专练参考答案计分':q.options.length?'按校对版参考答案计分':'按自评结果计分';
const keyLabel=()=>'参考答案';
function setPanel(title,list){
  const count=list.flatMap(([k])=>idsOf(k)).length;
  return `<section class="panel course"><div class="between"><h2>${title}</h2><span class="muted">${count} 题</span></div>`+
    list.map(([k,label,name])=>{
      const r=runs[k],size=idsOf(k).length;
      const status=r?.finished?'已完成':r?`已交 ${r.submitted.length}/${size}`:size+' 题';
      const num=k==='MOS'?'补':k.startsWith('C')?k.slice(1).padStart(2,'0'):k.startsWith('Q')?label.slice(-1):k.slice(1)+'–'+(+k.slice(1)+1);
      const text=name;
      return btn('paper',`<span class="num">${num}</span><span>${text}</span><small class="${r?.finished?'win':r?'accent':''}">${status}</small>${icon('right')}`,'chapter',`data-unit="${k}" aria-label="${paperNames[k]}，${status}"`);
    }).join('')+'</section>';
}
function chapters(){
  return heading('微电子器件物理',`2026 秋　/　原题 196 道 · 专练 ${idsOf('MOS').length} 道`,
    btn('about',icon('book')+'评分说明','quiet')+btn('paper','MOS 专练','btn','data-unit="MOS"')+btn('finals','综合测验'+icon('arrow')))+
    '<div class="columns">'+setPanel('第 1–13 章',sets.slice(0,13))+setPanel('第 14–26 章',sets.slice(13,26))+'</div>';
}
function paperList(){
  return heading('综合测验','微电子器件物理　/　2026 秋',btn('chapter',icon('prev')+'章节练习','quiet'))+
    '<div class="columns">'+setPanel('跨章测验',sets.filter(([k])=>k.startsWith('X')))+
    setPanel('课堂测验与专练',sets.filter(([k])=>k.startsWith('Q')||k==='MOS'))+'</div>';
}
function runHeader(run){
  const key=run.mode,exam=key==='exam',review=key==='review',back=sectionFor(key);
  const title=exam?'客观题模拟卷':review?'错题重练':paperNames[key];
  const label=review?'错题集':back==='chapter'?'章节目录':'测验目录';
  return heading(title,`微电子器件物理　/　${run.ids.length} 题 · ${tally(run).total} 分`,
    (exam?'':btn(back,icon('prev')+label,'quiet'))+btn('again',exam?'重新组卷':review?'重新打乱':'重新练习'));
}
function evidence(q){
  if(q.unit==='MOS')return `<p class="explain"><b>专练答案　</b>${esc(q.solution)}</p><p class="evidence">${esc(q.source)}</p>`;
  return `${q.issue?`<p class="caution"><b>${esc(q.issue)}</b>　${esc(q.note)}</p>`:''}
    <p class="explain"><b>校对答案　</b>${esc(q.solution)}</p>
    ${q.figure||''}
    ${q.source?`<p class="evidence">${esc(q.source)}</p>`:''}
    ${q.url?`<a class="small accent" href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">查阅依据 ↗</a>`:''}
    ${q.platform?`<details class="comparison" ${q.issue?'open':''}><summary>平台原答与解析</summary><p><b>平台答案　</b>${esc(q.platform)}</p>
      ${q.analysis?`<div>平台原解析　${q.analysis}</div>`:''}<p>原答说明　${esc(q.reference)}</p></details>`:'<p class="evidence">平台未显示答案，本题采用校对版解答。</p>'}`;
}
function resultNote(run){
  const flagged=run.ids.filter(id=>byId.get(id).issue);
  if(!flagged.length)return '';
  return `<div class="resultNote">以下 ${flagged.length} 道题有校对说明，可点击题号查看。<div class="links">${flagged.map(id=>btn('jump',id,'btn',`data-index="${run.ids.indexOf(id)}"`)).join('')}</div></div>`;
}
function about(){
  popup('题库、评分与版权说明',`<p>2026 秋微电子器件物理共 ${bank.length} 题。原有 77 份在线测试共 196 题，另有 5 道 MOS 与 MOSFET 合并题。各组进度单独保存。</p>
    <p>原测验沿用原题分值。专练含 3 道多选和 2 道单选，共 8 分。模拟考试从全部 ${mockPool.length} 道选择题中随机抽取 20 道单选、10 道多选，分别每题 1 分和 2 分，共 40 分。多选需全部选对。</p>
    <p>填空和问答可以输入答案或在纸上作答，核对后自行判断对错。答错会加入错题集，空题计零分。登录后作答文字也会随进度同步。</p>
    <p>平台显示了 134 题的答案。自动判分采用校对版建议，提交后可对照平台原答。31 题附有题意、模型或答案分歧等说明，成绩仅供复习参考。</p>
    <p>代码采用 MIT 许可证。题库著作权归各自权利人所有，详见<a href="https://github.com/quxiaolei233/final-exam/blob/main/docs/QUESTION_BANK_NOTICE.md" target="_blank" rel="noopener noreferrer">题库版权声明</a>。</p>`,btn('close','知道了','fill'));
}
