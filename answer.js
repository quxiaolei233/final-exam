// 只在收到回答时加载本站的渲染器。原文留在会话里供追问使用。
import MarkdownIt from './vendor/markdown-it-15.2.0.js';
import './vendor/katex-0.19.1.js';

const stylesheet=document.createElement('link');
stylesheet.rel='stylesheet';
stylesheet.href=new URL('./vendor/katex-0.19.1.css',import.meta.url).href;
document.head.append(stylesheet);

const md=new MarkdownIt({html:false,breaks:true,linkify:false,maxNesting:32});
md.disable(['link','image','autolink','reference']);

// 先于 Markdown 的反斜线转义识别公式。代码块和行内代码由解析器原样保留。
const delimiters=new Map([['\\(','\\)'],['\\[','\\]'],['$$','$$'],['$','$']]);
md.inline.ruler.before('escape','formula',(state,silent)=>{
  const {src,pos,posMax}=state;
  const first=src.slice(pos,pos+2);
  const start=delimiters.has(first)?first:src[pos];
  const end=delimiters.get(start);
  if(!end||start==='$'&&/\s/.test(src[pos+1]))return false;
  const from=pos+start.length;
  let to=src.indexOf(end,from);
  while(to>=0&&to<posMax&&src[to-1]==='\\')to=src.indexOf(end,to+end.length);
  if(to<=from||to+end.length>posMax||start==='$'&&/\s/.test(src[to-1]))return false;
  if(!silent){
    const token=state.push('formula','',0);
    token.content=src.slice(from,to).trim();
    token.block=start==='\\['||start==='$$';
  }
  state.pos=to+end.length;
  return true;
});
md.renderer.rules.formula=(tokens,i,options,env)=>{
  env.formulas.push(tokens[i]);
  return '<span class="ai-math"></span>';
};

export function renderAnswer(el,text){
  const env={formulas:[]};
  const template=document.createElement('template');
  // 仅使用关闭了 HTML、图片和链接的 Markdown 输出，公式原文不会拼进 HTML。
  template.innerHTML=md.render(text,env);
  const math=template.content.querySelectorAll('.ai-math');
  math.forEach((node,i)=>{
    const {content,block}=env.formulas[i];
    if(block)node.classList.add('display');
    try{
      window.katex.render(content,node,{displayMode:block,trust:false,strict:'ignore',
        maxExpand:300,maxSize:12,throwOnError:true});
    }catch{
      // 单个残缺公式不影响其余段落。
      node.textContent=content;
    }
  });
  el.replaceChildren(template.content);
}
