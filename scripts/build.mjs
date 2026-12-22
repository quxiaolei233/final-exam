// 首页与两门课共用导航、弹窗和宠物。课程页可单独下载，在线时按需加载账号模块。
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const file=path=>new URL('../'+path,import.meta.url);
const read=path=>readFileSync(file(path),'utf8');
const logo=read('assets/logo.svg').trim();
const symbol=(id,svg)=>svg.replace('<svg ',`<symbol id="${id}" `).replace('</svg>','</symbol>');
const shared={
  favicon:'data:image/svg+xml;base64,'+Buffer.from(logo).toString('base64'),
  symbol:symbol('mascot',logo),
  base:read('src/base.css'),
  ui:read('src/ui.js'),
  pet:read('src/pet.html').replace(/{{(atlas|glasses)}}/g,(_,part)=>'data:image/webp;base64,'+
    readFileSync(file(part==='atlas'?'assets/firefly.webp':'assets/firefly-glasses.webp')).toString('base64')).replace('{{tutor}}',read('src/tutor.html')),
  petStyle:read('src/pet.css')+read('src/tutor.css'),
  petScript:read('src/tutor.js')+read('src/firefly.js').replace('{{frames}}',
    JSON.stringify(JSON.parse(read('assets/firefly.json'))))+read('src/pet.js')
};
function build(template,path,values){
  const fields={...shared,...values};
  const page=read('src/'+template).replace(/{{(\w+)}}/g,(_,name)=>{
    if(!Object.hasOwn(fields,name))throw Error('未定义的模板变量 '+name);
    return fields[name];
  });
  const script=page.match(/<script>([\s\S]+?)<\/script>/)[1].replace(/\r\n?/g,'\n');
  const hash=createHash('sha256').update(script).digest('base64');
  const html=page.replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'sha256-"+hash+"'");
  if(process.argv.includes('--check')){
    if(html!==read(path))throw Error(path+' 需要运行 npm run build 更新');
  }else writeFileSync(file(path),html);
}
const cover=name=>'data:image/svg+xml;base64,'+Buffer.from(read('assets/'+name+'.svg')).toString('base64');
build('home.html','index.html',{devices:cover('devices'),writing:cover('writing')});
for(const [key,title,credit] of [
  ['writing','论文写作与学术规范','郑倍雄 · '],
  ['devices','微电子器件物理','']
]){
  const code=read('src/'+key+'.js').replace(/{{(bank|mos)}}/g,(_,part)=>{
    const path=part==='bank'?key:'devices-mos';
    return read('src/'+path+'.json').trim().replaceAll('<','\\u003c');
  });
  if(!process.argv.includes('--check'))mkdirSync(file(title),{recursive:true});
  build('course.html',title+'/index.html',{title,credit,code,css:key==='devices'?read('src/devices.css'):''});
}
