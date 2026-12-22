-- 每个账号只有一项跨课程的墨镜偏好，游客设置仅保存在浏览器。
begin;
create table if not exists public.companion_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sunglasses boolean not null default false
);
alter table public.companion_preferences enable row level security;
revoke all on public.companion_preferences from public, anon, authenticated;
grant select, insert, update on public.companion_preferences to authenticated;
do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname='public'
      and tablename='companion_preferences' and policyname='own_companion'
  ) then
    create policy own_companion on public.companion_preferences
      for all to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
end $$;
commit;
