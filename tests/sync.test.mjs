import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {equal, reconcile} from '../sync.js';

test('自托管的客户端与锁定的官方发行包一致',async()=>{
  const {version}=JSON.parse(await readFile('node_modules/@supabase/supabase-js/package.json'));
  assert.deepEqual(await readFile('vendor/supabase-'+version+'.js'),
    await readFile('node_modules/@supabase/supabase-js/dist/umd/supabase.js'));
});

test('答疑排版脚本和数学字体与锁定的依赖一致',async()=>{
  for(const [name,file] of [['markdown-it','browser/markdown-it.esm.min.mjs'],['katex','katex.min.js']]){
    const {version}=JSON.parse(await readFile('node_modules/'+name+'/package.json'));
    assert.deepEqual(await readFile('vendor/'+name+'-'+version+'.js'),
      await readFile('node_modules/'+name+'/dist/'+file));
  }
  const {version}=JSON.parse(await readFile('node_modules/katex/package.json'));
  const css=await readFile('vendor/katex-'+version+'.css','utf8');
  const files=[...css.matchAll(/url\((fonts\/KaTeX_[\w-]+\.woff2)\)/g)];
  assert.equal(files.length,20);
  for(const [,file] of files){
    assert.deepEqual(await readFile('vendor/'+file),await readFile('node_modules/katex/dist/'+file));
  }
});

const wrong={count:1,wrongAt:100,fixedAt:0,chosen:'A'};
const state=()=>({mistakes:{a:wrong},runs:{exam:{mode:'exam',attempt:'1',ids:['a','b'],
  index:0,picks:{},submitted:[],flags:[],finished:false}},last:'exam'});

test('错题删除不会被旧副本恢复，新的订正会传播，重复备份不叠加次数',()=>{
  const a=state(), b=state();
  delete a.mistakes.a;
  b.mistakes.b=wrong;
  assert.deepEqual(reconcile(state(),a,b).progress.mistakes,{b:wrong});
  b.mistakes.a={...wrong,fixedAt:125};
  assert.equal(reconcile(state(),state(),b).progress.mistakes.a.fixedAt,125);
  assert.equal(reconcile(state(),b,b).progress.mistakes.a.count,1);
  assert.ok(equal({a:1,b:2},{b:2,a:1}));
});

test('不同设备对同一套题分别作答，题序、草稿、标记和提交记录一起恢复',()=>{
  const a=state(),b=state();
  Object.assign(a.runs.exam,{flags:['b'],picks:{a:'B'},submitted:['a']});
  Object.assign(b.runs.exam,{picks:{b:'A'},index:1});
  const {progress,conflicts}=reconcile(state(),a,b);
  assert.deepEqual(conflicts,[]);
  assert.deepEqual(progress.runs.exam,{...a.runs.exam,index:1,picks:{a:'B',b:'A'}});
});

test('不同卷、同题不同答案和交卷后新增答案均需确认，只替换冲突练习',()=>{
  for(const delta of [{attempt:'2'},{picks:{a:'C'}},{finished:true}]){
    const a=state(),b=state();
    a.runs.exam.picks.a='A';
    Object.assign(b.runs.exam,delta);
    b.mistakes.b=wrong;
    assert.deepEqual(reconcile(state(),a,b).conflicts,['exam']);
    for(const side of ['local','remote']){
      const {progress}=reconcile(state(),a,b,side);
      assert.deepEqual(progress.runs.exam,(side==='local'?a:b).runs.exam);
      assert.deepEqual(progress.mistakes,b.mistakes);
    }
  }
});
