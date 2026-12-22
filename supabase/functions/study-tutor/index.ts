import { createTutor } from './handler.js';

Deno.serve(createTutor({
  origin: Deno.env.get('STUDY_ORIGIN') || 'https://quxiaolei233.github.io',
  url: Deno.env.get('SUPABASE_URL')!,
  anon: Deno.env.get('SUPABASE_ANON_KEY')!,
  service: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
}));
