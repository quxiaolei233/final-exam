import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('SQL 可重复执行，匿名用户不能读写，两个账号的同一门课互相隔离', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const setup = await readFile(new URL('../supabase/setup.sql',import.meta.url),'utf8');
  const first = '00000000-0000-4000-a000-000000000001';
  const second = '00000000-0000-4000-a000-000000000002';
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${first}'), ('${second}');
    create function auth.uid() returns uuid language sql stable
      as $$select current_setting('request.jwt.claim.sub',true)::uuid$$;
    grant usage on schema auth to authenticated;
  `);
  await db.exec(setup);
  const prefs=await readFile(new URL('../supabase/companion.sql',import.meta.url),'utf8');
  await db.exec(prefs);
  await db.exec(prefs);
  const glasses=async id=>db.query('insert into companion_preferences values ($1,true) on conflict(user_id) do update set sunglasses=true',[id]);
  const login = id => db.exec(`set role authenticated; set request.jwt.claim.sub = '${id}'`);
  const insert = id => db.query(`insert into exam_progress values ($1,'course',1,'{"mistakes":{},"runs":{}}')`,[id]);
  const select = async () => (await db.query('select * from exam_progress')).rows;
  await db.exec('set role anon');
  await assert.rejects(glasses(first),/permission denied/);
  await assert.rejects(select,/permission denied/);
  await assert.rejects(insert(first),/permission denied/);
  await login(first);
  await glasses(first);
  await glasses(first);
  await insert(first);
  await db.exec('reset role');
  await db.exec(setup);
  await login(second);
  assert.equal((await db.query('select * from companion_preferences')).rows.length,0);
  await assert.rejects(glasses(first),/row-level security/);
  await glasses(second);
  await assert.rejects(db.query("update companion_preferences set user_id=$1",[first]),/row-level security/);
  assert.deepEqual(await select(),[]);
  await assert.rejects(insert(first),/row-level security/);
  assert.equal((await db.query('update exam_progress set version=2')).affectedRows,0);
  await insert(second);
  await assert.rejects(db.query('delete from exam_progress'),/permission denied/);
  await assert.rejects(db.query('update exam_progress set user_id=$1',[first]),/permission denied/);
  await assert.rejects(db.query("update exam_progress set progress='{}'"),/check constraint/);
  const update = () => db.query("update exam_progress set version=2 where version=1 returning version");
  assert.equal((await update()).affectedRows,1);
  assert.equal((await update()).affectedRows,0);
  await login(first);
  assert.equal((await select())[0].version,1);
});

test('答疑密钥只有服务端能调用，换钥、解绑与删除账号会清理旧密钥', async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  const uid='a0000000-0000-4000-a000-000000000001';
  const other='b0000000-0000-4000-a000-000000000002';
  // 用内存表模拟 Vault 的接口，仅用于测试授权及生命周期。
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${uid}'), ('${other}');
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create schema vault;
    create table vault.secrets(id uuid primary key default gen_random_uuid(),secret text);
    create view vault.decrypted_secrets as select id,secret as decrypted_secret from vault.secrets;
    create function vault.create_secret(text) returns uuid language sql as
      $$insert into vault.secrets(secret) values ($1) returning id$$;
  `);
  const setup=(await readFile(new URL('../supabase/tutor.sql',import.meta.url),'utf8'))
    .replace(/^create extension .*;$/m,'');
  await db.exec(setup);
  await db.exec(setup);
  const rpc=async(action,rev=null,key=null,id=uid)=>(await db.query(
    'select public.study_tutor($1,$2,$3,$4,$5) as data',[id,action,rev,'gpt-4.1-mini',key])).rows[0].data;
  const custom=async(rev,provider,model='openai/gpt-4.1-mini',secret=null)=>(await db.query(
    "select public.study_tutor($1,'save',$2,$3,$4,$5,true) as data",[uid,rev,model,secret,provider])).rows[0].data;
  for (const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    await assert.rejects(rpc('status'),/permission denied/);
    await assert.rejects(custom(null,'openai'),/permission denied/);
    await assert.rejects(db.query('select * from study_private.tutors'),/permission denied/);
    await assert.rejects(db.query('select * from vault.decrypted_secrets'),/permission denied/);
  }
  await db.exec('set role service_role');
  const a=await rpc('save',null,'sample-key-alice');
  assert.deepEqual(await rpc('status'),{model:'gpt-4.1-mini',revision:a.revision,provider:'openai',vision:true});
  assert.equal((await rpc('ask',a.revision,null,other)).error,'changed');
  assert.equal((await rpc('ask',a.revision)).secret,'sample-key-alice');
  assert.equal((await custom(a.revision,'openrouter')).error,'invalid');
  assert.equal((await custom(a.revision,'openai','https://bad.test')).error,'invalid');
  const same=await custom(a.revision,'openai','gpt-4.1');
  assert.equal((await rpc('ask',same.revision)).secret,'sample-key-alice');
  const b=await custom(same.revision,'openrouter','openai/gpt-4.1-mini','replacement-key');
  assert.equal((await rpc('status')).provider,'openrouter');
  assert.equal((await rpc('ask',a.revision)).error,'changed');
  assert.equal((await rpc('remove',a.revision)).error,'changed');
  for(let i=0;i<4;i++)assert.equal((await rpc('ask',b.revision)).secret,'replacement-key');
  assert.equal((await rpc('ask',b.revision)).error,'limited');
  await rpc('save',null,'sample-key-bob',other);
  await rpc('remove',b.revision);
  assert.equal((await rpc('status')).model,null);
  await db.exec('reset role');
  const keys=async()=>(await db.query('select secret from vault.secrets')).rows;
  assert.deepEqual(await keys(),[{secret:'sample-key-bob'}]);
  await db.query('delete from auth.users where id=$1',[other]);
  assert.deepEqual(await keys(),[]);
});
