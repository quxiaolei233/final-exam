// 一个公共模板，输出各自可以离线打开的单文件。线上继续按需加载账号模块。
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const file=path=>new URL('../'+path,import.meta.url);
const read=path=>readFileSync(file(path),'utf8');
for(const [key,title,credit] of [
  ['writing','论文写作与学术规范','郑倍雄 · '],
  ['devices','微电子器件物理','']
]){
  const code=read('src/'+key+'.js').replace(/{{(bank|mos)}}/g,(_,part)=>{
    const path=part==='bank'?key:'devices-mos';
    return read('src/'+path+'.json').trim().replaceAll('<','\\u003c');
  });
  const values={title,credit,code,css:key==='devices'?read('src/devices.css'):''};
  const html=read('src/course.html').replace(/{{(\w+)}}/g,(_,name)=>values[name]);
  const path=title+'/index.html';
  if(process.argv.includes('--check')){
    if(html!==read(path))throw Error(path+' 需要运行 npm run build 更新');
  }else{
    mkdirSync(file(title),{recursive:true});
    writeFileSync(file(path),html);
  }
}
