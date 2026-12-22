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

-- 旧版本只有两种模型。按原服务商迁移，已有密钥和用量保持不变。
alter table study_private.tutors add column if not exists provider text;
alter table study_private.tutors add column if not exists vision boolean;
update study_private.tutors set
  provider=case model when 'gpt-4.1-mini' then 'openai' when 'deepseek-flash' then 'deepseek' end,
  vision=(model='gpt-4.1-mini')
  where provider is null;
alter table study_private.tutors alter column provider set not null;
alter table study_private.tutors alter column vision set not null;

-- 替换密钥、解绑、注销账号时一并删除旧的 Vault 记录。
create or replace function study_private.drop_tutor_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='DELETE' or old.secret_id is distinct from new.secret_id then
    delete from vault.secrets where id = old.secret_id;
  end if;
  return null;
end $$;
revoke all on function study_private.drop_tutor_secret() from public, anon, authenticated;
drop trigger if exists cleanup_key on study_private.tutors;
create trigger cleanup_key after delete or update of secret_id on study_private.tutors
for each row execute function study_private.drop_tutor_secret();

-- 仅供受信任的 Edge Function 调用。p_owner 来自 Auth 验证结果。
create or replace function study_private.tutor_request(
  p_owner uuid, p_action text, p_revision uuid, p_model text, p_secret text,
  p_provider text, p_vision boolean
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
    return jsonb_build_object('model',item.model,'revision',item.revision,
      'provider',item.provider,'vision',item.vision);
  end if;
  if item.revision is distinct from p_revision then
    return '{"error":"changed"}'::jsonb;
  end if;
  if p_action = 'save' then
    if p_provider is null or p_provider not in ('deepseek','openai','openrouter','gemini','siliconflow')
      or p_vision is null or p_model is null or p_model !~ '^[A-Za-z0-9][A-Za-z0-9_.:/@-]{0,79}$'
      or p_model ~* '^(sk-|AIza)' or p_model ~ '(//|[.][.])' then
      return '{"error":"invalid"}'::jsonb;
    end if;
    if p_secret is null then
      if item.provider is distinct from p_provider then
        return '{"error":"invalid"}'::jsonb;
      end if;
      ref := item.secret_id;
    else
      if length(p_secret) not between 12 and 512 or p_secret=p_model then
        return '{"error":"invalid"}'::jsonb;
      end if;
      ref := vault.create_secret(p_secret);
    end if;
    if item.owner is null then
      insert into study_private.tutors(owner,secret_id,model,provider,vision)
        values(p_owner,ref,p_model,p_provider,p_vision) returning * into item;
    else
      update study_private.tutors set model=p_model,provider=p_provider,vision=p_vision,
        secret_id=ref,revision=gen_random_uuid()
        where owner=p_owner returning * into item;
    end if;
    return jsonb_build_object('model',item.model,'revision',item.revision,
      'provider',item.provider,'vision',item.vision);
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
    select jsonb_build_object('model',item.model,'provider',item.provider,
      'vision',item.vision,'secret',decrypted_secret) into result
      from vault.decrypted_secrets where id=item.secret_id;
    return coalesce(result,'{"error":"missing"}'::jsonb);
  end if;
  return '{"error":"missing"}'::jsonb;
end $$;
revoke all on function study_private.tutor_request(uuid,text,uuid,text,text,text,boolean) from public, anon, authenticated;
grant execute on function study_private.tutor_request(uuid,text,uuid,text,text,text,boolean) to service_role;

create or replace function public.study_tutor(
  p_owner uuid, p_action text, p_revision uuid, p_model text, p_secret text,
  p_provider text, p_vision boolean
) returns jsonb language sql security invoker set search_path = '' as $$
  select study_private.tutor_request(p_owner,p_action,p_revision,p_model,p_secret,p_provider,p_vision)
$$;
revoke all on function public.study_tutor(uuid,text,uuid,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.study_tutor(uuid,text,uuid,text,text,text,boolean) to service_role;

-- 兼容旧版服务端的五参数请求。
create or replace function study_private.tutor_request(
  p_owner uuid, p_action text, p_revision uuid default null,
  p_model text default null, p_secret text default null
) returns jsonb language sql security invoker set search_path = '' as $$
  select study_private.tutor_request(p_owner,p_action,p_revision,p_model,p_secret,
    case p_model when 'deepseek-flash' then 'deepseek' when 'gpt-4.1-mini' then 'openai' end,
    p_model='gpt-4.1-mini')
$$;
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
