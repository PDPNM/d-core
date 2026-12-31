-- Fails (non-zero exit) if one user can reach another user's data.
\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.threads(id, user_id) select id, id from auth.users;
insert into public.messages(user_id, thread_id, role) select id, id, 'user' from auth.users;
insert into public.memories(user_id, content) select id, 'secret' from auth.users;
insert into public.orbit_items(user_id, title) select id, 'secret' from auth.users;

set role anon;
do $$ begin
  assert (select count(*) from public.messages) = 0, 'anonymous can read messages';
  assert (select count(*) from public.orbit_items) = 0, 'anonymous can read reminders';
  begin
    perform public.delete_my_account();
    raise exception 'anonymous can call delete_my_account';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
do $$
declare n int;
  other constant uuid := '00000000-0000-0000-0000-00000000000b';
begin
  assert (select count(*) from public.threads) = 1, 'user can see other threads';
  assert (select count(*) from public.messages) = 1, 'user can see other messages';
  assert (select count(*) from public.memories) = 1, 'user can see other memories';
  assert (select count(*) from public.orbit_items) = 1, 'user can see other reminders';
  update public.memories set content = 'changed' where user_id = other;
  get diagnostics n = row_count;
  assert n = 0, 'user can edit other memories';
  update public.orbit_items set title = 'changed' where user_id = other;
  get diagnostics n = row_count;
  assert n = 0, 'user can edit other reminders';
  begin
    insert into public.orbit_items(user_id, title, thread_id) values (auth.uid(), 'x', other);
    raise exception 'user can link a reminder to another user''s chat';
  exception when insufficient_privilege then null;
  end;
  delete from public.threads where user_id = other;
  get diagnostics n = row_count;
  assert n = 0, 'user can delete other threads';
  begin
    insert into public.messages(user_id, thread_id, role) values (auth.uid(), other, 'user');
    raise exception 'user can write into another user''s thread';
  exception when insufficient_privilege then null;
  end;
  perform public.delete_my_account();
end $$;

reset role;
do $$ begin
  assert (select count(*) from auth.users) = 1, 'wrong number of accounts deleted';
  assert (select count(*) from public.messages) = 1, 'deletion did not cascade to own data only';
  assert (select title from public.orbit_items) = 'secret', 'deletion did not cascade to own reminders only';
  assert (select content from public.memories) = 'secret', 'other user''s data changed';
end $$;
\echo SECURITY_TESTS_PASSED
