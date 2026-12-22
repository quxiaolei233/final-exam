-- 在同一个 Supabase 项目中执行。只保存模型设置和调用计数，不保存题目或对话。
begin;
create extension if not exists supabase_vault with schema vault;
create schema if not exists study_private;
revoke all on schema study_private from public, anon, authenticated;
grant usage on schema study_private to service_role;

create table if not exists study_private.tutors (
  owner uuid primary key references auth.users(id) on delete cascade,
  secret_id uuid not null unique,
  revision uuid not null default gen_random_uuid(),
  model text not null check (length(model) between 1 and 80),
  minute_start timestamptz not null default now(),
  minute_calls integer not null default 0,
  day_start date not null default current_date,
  day_calls integer not null default 0
);
alter table study_private.tutors enable row level security;
revoke all on study_private.tutors from public, anon, authenticated;

-- 替换密钥、解绑、注销账号时一并删除旧的 Vault 记录。
create or replace function study_private.drop_tutor_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where id = old.secret_id;
  return null;
end $$;
revoke all on function study_private.drop_tutor_secret() from public, anon, authenticated;
drop trigger if exists cleanup_key on study_private.tutors;
create trigger cleanup_key after delete or update of secret_id on study_private.tutors
for each row execute function study_private.drop_tutor_secret();

-- 仅供受信任的 Edge Function 调用。p_owner 来自 Auth 验证结果。
create or replace function study_private.tutor_request(
  p_owner uuid, p_action text, p_revision uuid default null,
  p_model text default null, p_secret text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item study_private.tutors%rowtype;
  ref uuid;
  result jsonb;
begin
  if current_setting('role',true) is distinct from 'service_role' or auth.uid() is not null then
    raise insufficient_privilege;
  end if;
  select * into item from study_private.tutors where owner = p_owner for update;
  if p_action = 'status' then
    return jsonb_build_object('model',item.model,'revision',item.revision);
  end if;
  if item.revision is distinct from p_revision then
    return '{"error":"changed"}'::jsonb;
  end if;
  if p_action = 'save' then
    if p_secret is null or length(p_secret) not between 12 and 512 or p_model is null
      or p_model not in ('deepseek-flash','gpt-4.1-mini') then
      return '{"error":"invalid"}'::jsonb;
    end if;
    ref := vault.create_secret(p_secret);
    if item.owner is null then
      insert into study_private.tutors(owner,secret_id,model)
        values(p_owner,ref,p_model) returning * into item;
    else
      update study_private.tutors set model=p_model,secret_id=ref,revision=gen_random_uuid()
        where owner=p_owner returning * into item;
    end if;
    return jsonb_build_object('model',item.model,'revision',item.revision);
  elsif p_action = 'remove' then
    delete from study_private.tutors where owner=p_owner;
    return '{"model":null,"revision":null}'::jsonb;
  elsif p_action = 'ask' and item.owner is not null then
    if (item.minute_start > now()-interval '1 minute' and item.minute_calls>=6)
      or (item.day_start=current_date and item.day_calls>=60) then
      return '{"error":"limited"}'::jsonb;
    end if;
    update study_private.tutors set
      minute_start=case when minute_start<=now()-interval '1 minute' then now() else minute_start end,
      minute_calls=case when minute_start<=now()-interval '1 minute' then 1 else minute_calls+1 end,
      day_start=current_date,day_calls=case when day_start=current_date then day_calls+1 else 1 end
      where owner=p_owner;
    select jsonb_build_object('model',item.model,'secret',decrypted_secret) into result
      from vault.decrypted_secrets where id=item.secret_id;
    return coalesce(result,'{"error":"missing"}'::jsonb);
  end if;
  return '{"error":"missing"}'::jsonb;
end $$;
revoke all on function study_private.tutor_request(uuid,text,uuid,text,text) from public, anon, authenticated;
grant execute on function study_private.tutor_request(uuid,text,uuid,text,text) to service_role;

create or replace function public.study_tutor(
  p_owner uuid, p_action text, p_revision uuid default null,
  p_model text default null, p_secret text default null
) returns jsonb language sql security invoker set search_path = '' as $$
  select study_private.tutor_request(p_owner,p_action,p_revision,p_model,p_secret)
$$;
revoke all on function public.study_tutor(uuid,text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.study_tutor(uuid,text,uuid,text,text) to service_role;
commit;
