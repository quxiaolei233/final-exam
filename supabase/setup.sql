-- 期末自测 · 在 Supabase SQL Editor 中一次执行整段。可重复运行，保留已有进度。
begin;

create table if not exists public.exam_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id text not null check (length(course_id) between 1 and 100),
  version integer not null check (version > 0),
  progress jsonb not null check (
    jsonb_typeof(progress) = 'object'
    and progress ?& array['mistakes', 'runs']
    and jsonb_typeof(progress->'mistakes') = 'object'
    and jsonb_typeof(progress->'runs') = 'object'
    and octet_length(progress::text) <= 524288
  ),
  primary key (user_id, course_id)
);

alter table public.exam_progress enable row level security;
revoke all on public.exam_progress from public, anon, authenticated;
grant select, insert, update (progress, version) on public.exam_progress to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public'
      and tablename = 'exam_progress' and policyname = 'own_exam_progress'
  ) then
    create policy own_exam_progress on public.exam_progress
      for all to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
end $$;

commit;
