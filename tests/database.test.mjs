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
  const login = id => db.exec(`set role authenticated; set request.jwt.claim.sub = '${id}'`);
  const insert = id => db.query(`insert into exam_progress values ($1,'course',1,'{"mistakes":{},"runs":{}}')`,[id]);
  const select = async () => (await db.query('select * from exam_progress')).rows;
  await db.exec('set role anon');
  await assert.rejects(select,/permission denied/);
  await assert.rejects(insert(first),/permission denied/);
  await login(first);
  await insert(first);
  await db.exec('reset role');
  await db.exec(setup);
  await login(second);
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
