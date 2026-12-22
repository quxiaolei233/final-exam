import test from 'node:test';
import assert from 'node:assert/strict';
import {createTutor} from '../supabase/functions/study-tutor/handler.js';

const server={origin:'https://study.test',url:'https://db.test',anon:'anon',service:'private-test'};
const revision='70000000-0000-4000-8000-000000000001';
const model='gpt-4.1-mini', secret='sample-credential-123';
const query={action:'ask',intent:'follow',model,revision,question:'怎么看？',context:'题目',turns:[]};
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

test('提示词按需组合，聊天不带讲题规范，相关设定和桌宠属性只读白名单',async()=>{
  const {run,calls}=api();
  const chat={action:'ask',intent:'chat',model,revision,question:'你好',
    pet:{glasses:false,quiet:false,burgers:1,streak:0}};
  async function messages(payload){
    const before=calls.length;
    assert.equal((await run(payload)).status,200);
    assert.equal(calls.length-before,3); // 验证身份、读取绑定、一次模型请求
    return calls.at(-1).body.messages;
  }
  const hello=await messages(chat);
  assert.equal(hello.length,2);
  assert.equal(hello.at(-1).content,'你好');
  const core=hello[0].content;
  assert.match(core,/【过去】.*流萤.*格拉默.*萨姆.*失熵症.*星核猎手/);
  assert.match(core,/【内心】.*自己做主.*选择留给/);
  assert.match(core,/【反差感】.*步态.*合影/);
  assert.match(core,/【语言风格】.*朋友.*不催学.*不虚构记忆/);
  assert.doesNotMatch(core,/公式|LaTeX|考点|题图|选项|资料|汉堡|银狼|卡芙卡|AR-26710/);
  assert.ok(core.length>=320&&core.length<=380);
  const everyday=await messages({...chat,question:'我感觉我的人生好像都被别人安排好了。'});
  assert.equal(everyday[0].content,core);
  const past=await messages({...chat,question:'你的身世呢？'});
  assert.match(past[0].content,/AR-26710/);
  assert.equal(past[0].content.split('格拉默').length,2);
  assert.doesNotMatch(past[0].content,/银狼|卡芙卡/);
  const wolf=await messages({...chat,question:'银狼是怎么玩游戏的？'});
  assert.match(wolf[0].content,/银狼/);
  assert.doesNotMatch(wolf[0].content,/AR-26710|卡芙卡/);
  const pet={...chat.pet,glasses:true,quiet:true,recent:'pat',burgers:3,streak:4,done:8,course:'devices',other:'无关文字'};
  const info=(await messages({...chat,pet,question:'看看状态和进度'}))[0].content;
  assert.match(info,/戴墨镜.*安静.*摸头.*3个汉堡.*连对4题.*微电子器件物理.*提交8题/);
  assert.doesNotMatch(info,/无关文字/);
  const math=await messages({...chat,question:'给我讲一下求导公式'});
  assert.match(math[0].content,/LaTeX/);
  const turns=Array(2).fill({q:'问'.repeat(500),a:'答'.repeat(900)});
  const follow=await messages({...chat,turns});
  assert.equal(follow.length,6);
  assert.ok(follow[1].content.length<=160&&follow[2].content.length<=180);
  const explain=await messages({...query,intent:'explain',turns});
  assert.equal(explain.length,2);
  assert.match(explain[0].content,/首行给答案.*推导.*逐项.*考点.*易错/);
  assert.doesNotMatch(explain[0].content,/银狼|恐龙|闲聊|格拉默|【内心】/);
  const hint=await messages({...query,intent:'hint',turns});
  assert.equal(hint.length,2);
  assert.match(hint[0].content,/绝不透露答案/);
  assert.doesNotMatch(hint[0].content,/首行给答案|逐项/);
  assert.equal((await messages({...query,turns})).length,4);
  assert.match((await messages({...query,intent:'page'}))[0].content,/复习建议/);
});

test('拒绝给聊天夹带题目或伪造状态，旧网页手输聊天也不会将题图或历史传给模型',async()=>{
  const {run,calls}=api();
  const chat={action:'ask',model,revision,intent:'chat',question:'陪我说会儿话'};
  const pet={glasses:true,quiet:false,burgers:0,streak:1};
  const images=['data:image/jpeg;base64,/9j/AAAA'];
  for(const extra of [{context:'题干'},{images},{intent:'other'},{intent:'follow'},
    ...[{course:'伪造课程'},{recent:'其他指令'},{done:-4},{burgers:1.4},{glasses:'true'}].map(x=>({pet:{...pet,...x}}))]){
    assert.equal((await run({...chat,...extra})).status,400);
  }
  assert.ok(calls.every(c=>c.url.endsWith('/user')));
  assert.equal((await run({...query,intent:undefined,question:chat.question,images,turns:[{q:'旧题',a:'旧解析'}]})).status,200);
  const messages=calls.at(-1).body.messages;
  assert.equal(messages.length,2);
  assert.equal(messages.at(-1).content,chat.question);
  assert.doesNotMatch(JSON.stringify(messages),/旧题|题目|旧解析|base64/);
});
