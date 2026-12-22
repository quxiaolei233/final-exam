import test from 'node:test';
import assert from 'node:assert/strict';
import {createTutor} from '../supabase/functions/study-tutor/handler.js';

const server={origin:'https://study.test',url:'https://db.test',anon:'anon',service:'private-test'};
const revision='70000000-0000-4000-8000-000000000001';
const model='gpt-4.1-mini', secret='sample-credential-123';
const query={action:'ask',model,revision,question:'怎么看？',context:'题目',turns:[]};
function api({row={model,revision,secret,provider:'openai',vision:true},user={id:'owner'},reply='回答',code=200}={}){
  const calls=[];
  const handle=createTutor(server,async(url,init)=>{
    calls.push({url,...init,body:init.body&&JSON.parse(init.body)});
    if(url.endsWith('/user'))return Response.json(user);
    if(url.endsWith('/study_tutor'))return Response.json(row);
    return Response.json({choices:[{message:{content:reply}}]},{status:code});
  });
  const run=async(body,headers={})=>{
    const response=await handle(new Request(server.url,{method:'POST',body:JSON.stringify(body),
      headers:{'content-type':'application/json',origin:server.origin,authorization:'Bearer session',...headers}}));
    const text=await response.text();
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.ok(!text.includes(secret)&&!text.includes(server.service));
    return {status:response.status,...JSON.parse(text)};
  };
  return {run,calls};
}

test('身份、来源、大小和读图能力在请求模型前验证',async()=>{
  const {run,calls}=api();
  assert.equal((await run(query,{origin:'https://other.test'})).status,403);
  assert.equal((await run(query,{authorization:''})).status,401);
  assert.equal(calls.length,0);
  assert.equal((await api({user:{id:'owner',is_anonymous:true}}).run(query)).status,401);
  for(const input of [{question:' '.repeat(600001)},{images:['https://bad.test']},{model:'other'},
      {model:'deepseek-flash',provider:'https://other.test'},{turns:[{},{}]},{revision:null}]){
    assert.equal((await run({...query,...input})).status,400);
  }
  assert.ok(calls.every(c=>c.url.endsWith('/user')));
});

test('只读本人的设置，密钥不回显，保存、解绑和状态查询都不向模型发请求',async()=>{
  const {run,calls}=api();
  for(const action of ['status','save','remove']){
    assert.equal((await run({action,revision,model,secret,user:'someone'})).status,200);
    assert.equal(calls.at(-1).body.p_owner,'owner');
    assert.equal(calls.at(-1).body.p_secret,action==='save'?secret:undefined);
  }
  assert.equal(calls.length,6);
});

test('固定模型、地址和上限，拒绝使用被替换的凭据，屏蔽供应商原始错误',async()=>{
  const {run,calls}=api();
  const result=await run({...query,url:'https://bad.test',role:'system',max_tokens:3000,secret:'user-controlled',
    images:['data:image/jpeg;base64,/9j/AAAA']});
  assert.equal(result.answer,'回答');
  const provider=calls.at(-1);
  assert.equal(provider.url,'https://api.openai.com/v1/chat/completions');
  assert.equal(provider.redirect,'error');
  assert.equal(provider.headers.authorization,'Bearer '+secret);
  assert.equal(provider.body.max_completion_tokens,900);
  assert.match(provider.body.messages[0].content,/Markdown.*LaTeX/);
  assert.equal(provider.body.messages.at(-1).role,'user');
  assert.equal(provider.body.messages.at(-1).content[1].image_url.detail,'low');
  assert.ok(!JSON.stringify(provider.body).includes(secret));
  const ds=api({row:{model:'deepseek-flash',provider:'deepseek',vision:true,secret}});
  assert.equal((await ds.run(query)).status,409);
  assert.equal(ds.calls.length,2);
  assert.equal((await ds.run({...query,model:'deepseek-flash'})).status,200);
  assert.equal(ds.calls.at(-1).url,'https://api.deepseek.com/chat/completions');
  assert.equal((await api({row:{error:'limited'}}).run(query)).status,429);
  assert.equal((await api({reply:secret}).run(query)).status,502);
  assert.equal((await api({code:401,reply:secret}).run(query)).error,'key');
});

test('官方 Flash 接收题图，自填模型只使用已绑定的服务商，禁止更换请求地址',async()=>{
  const ds=api({row:{model:'deepseek-flash',provider:'deepseek',vision:true,secret}});
  const q={...query,model:'deepseek-flash',provider:'deepseek',images:['data:image/jpeg;base64,/9j/AAAA']};
  assert.equal((await ds.run(q)).status,200);
  assert.equal(ds.calls.at(-1).url,'https://api.deepseek.com/chat/completions');
  assert.equal(ds.calls.at(-1).body.model,'deepseek-flash');
  assert.equal(ds.calls.at(-1).body.messages.at(-1).content[1].image_url.url,q.images[0]);
  const other={model:'example/model-2:free',provider:'openrouter',vision:false};
  const custom=api({row:{...other,secret,revision}});
  for(const model of ['https://bad.test','../id','invalid model','sk-bad-key-here']){
    assert.equal((await custom.run({...other,action:'save',secret,model})).status,400);
  }
  assert.equal((await custom.run({...other,action:'save',secret})).status,200);
  assert.equal(custom.calls.at(-1).body.p_provider,'openrouter');
  assert.equal((await custom.run({...q,...other})).status,400);
  assert.equal((await custom.run({...query,...other,provider:'openai'})).status,409);
  assert.equal((await custom.run({...query,...other,url:'https://bad.test'})).status,200);
  assert.equal(custom.calls.at(-1).url,'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(custom.calls.at(-1).body.model,other.model);
});
