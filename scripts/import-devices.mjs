// 从同一版在线测试导入。JSON 保存校对记录，HTML 补充原题顺序、分值和作图解析。
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const folder=process.argv[2];
if(!folder)throw Error('请指定含题目.json 和 index.html 的在线测试目录');
const data=JSON.parse(readFileSync(join(folder,'题目.json'),'utf8'));
const html=readFileSync(join(folder,'index.html'),'utf8');
const byId=new Map(data.map(q=>[q.paper+'-'+q.number,q]));

// 对照校对版逐题指定。不要从含多个字母、备选解释的自然语言中猜测选项。
const reviewed={
  // 平台未显示答案的 40 道选择题
  '3-1':'A','3-2':'B','3-4':'ACD','4-1':'BCD','4-2':'BD','4-3':'D',
  '5-1':'ABC','5-2':'AC','5-3':'ABC','6-1':'CD','6-2':'BC','6-3':'AD',
  '7-1':'AB','7-2':'ABD','7-3':'D','8-1':'A','10-1':'C','10-3':'C',
  '13-2':'C','14-1':'A','14-2':'BC','14-3':'B','15-1':'ABCD','15-2':'D',
  '15-3':'A','16-1':'AD','16-2':'C','16-3':'C','16-4':'AD','16-5':'B',
  '18-1':'D','18-2':'ABD','19-1':'A','19-4':'BD','20-1':'C','20-2':'B',
  '20-3':'B','20-4':'D','20-5':'D','22-1':'ABD',
  // 按校对结论和线上题面判分，同时保留平台原答案与解析
  '76-1':'B','57-5':'B','54-4':'BD','40-2':'F'
};

// 只导入题面中的排版标签和内嵌图片。校对图只接受原图用到的静态 SVG 元素。
function validateMarkup(text,plot=false){
  const rest=text.replace(/<\/?(?:p|sub|sup|strong|em|b)>|<br\/>|<img src="data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+"\/>/g,'');
  const plain=plot?rest.replace(/<\/?(?:figure|figcaption|div|span|small|svg|text|polyline|rect)(?: (?:class|viewBox|role|aria-label|x|y|text-anchor|font-weight|width|height|fill|points)="[^"<>]*")*\/?>/g,''):rest;
  assert(!plain.includes('<')&&!/url\s*\(/i.test(plain),'题目含未识别的标签');
}
const bank=[];
for(const [,id,body] of html.matchAll(/<article id="q(\d+-\d+)">([\s\S]*?)<\/article>/g)){
  const q=byId.get(id);
  assert(q,'重复或未知题号 '+id);
  byId.delete(id);
  const score=Number(body.match(/^<small>\d+　\S+　\(([\d.]+)分\)/)?.[1]);
  const figure=body.match(/<figure>[\s\S]*?<\/figure>/)?.[0];
  assert(score>0&&q.stem&&q.my_answer&&q.my_explanation);
  validateMarkup(q.stem);
  validateMarkup(q.analysis);
  if(figure)validateMarkup(figure,true);
  if(q.source_url)assert.equal(new URL(q.source_url).protocol,'https:');
  const options=q.choices.map(([key,text],i)=>{
    assert.equal(key,String.fromCharCode(65+i)+'.');
    validateMarkup(text);
    return text;
  });
  const answer=options.length?(reviewed[id]||q.answer.replaceAll('、','')):null;
  if(options.length){
    assert(answer&&answer===[...'ABCDEFGHI'.slice(0,options.length)].filter(a=>answer.includes(a)).join(''),id);
    if(q.type==='单选')assert.equal(answer.length,1);
  }else assert(['填空','问答'].includes(q.type));
  const unit=q.group==='课堂测验'?'Q'+q.paper:q.group.includes('–')?'X'+q.group.split('–')[0]:'C'+q.group;
  bank.push({id:'M'+id,unit,title:q.title,kind:q.type,score,stem:q.stem,options,answer,
    solution:q.my_answer,why:q.my_explanation,platform:q.answer,reference:q.reference_explanation,
    analysis:q.analysis,issue:q.review_flag,note:q.review_note,source:q.source_note,url:q.source_url,figure});
}
assert.equal(byId.size,0);
assert.equal(bank.length,196);
assert.equal(new Set(bank.map(q=>q.id)).size,196);
writeFileSync(new URL('../src/devices.json',import.meta.url),'[\n'+bank.map(q=>'  '+JSON.stringify(q)).join(',\n')+'\n]\n');
