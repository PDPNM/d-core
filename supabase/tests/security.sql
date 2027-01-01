-- Fails (non-zero exit) if one user can reach another user's data.
\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.threads(id, user_id) select id, id from auth.users;
insert into public.messages(user_id, thread_id, role) select id, id, 'user' from auth.users;
insert into public.memories(user_id, content) select id, 'secret' from auth.users;
insert into public.orbit_items(user_id, title) select id, 'secret' from auth.users;
insert into public.push_devices(endpoint, user_id, p256dh, auth, public_key, private_key) select 'https://x/' || id, id, 'p', 'a', 'k', 's' from auth.users;

set role anon;
do $$ begin
  assert (select count(*) from public.messages) = 0, 'anonymous can read messages';
  assert (select count(*) from public.orbit_items) = 0, 'anonymous can read reminders';
  assert (select count(*) from public.push_devices) = 0, 'anonymous can read devices';
  begin
    perform public.reminder_alerts_ready();
    raise exception 'anonymous can call reminder_alerts_ready';
  exception when insufficient_privilege then null;
  end;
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
  assert (select count(*) from public.push_devices) = 1, 'user can see other devices';
  delete from public.push_devices where user_id = other;
  get diagnostics n = row_count;
  assert n = 0, 'user can remove other devices';
  begin
    insert into public.push_devices(endpoint, user_id, p256dh, auth, public_key, private_key) values ('https://x/new', other, 'p', 'a', 'k', 's');
    raise exception 'user can add a device to another account';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.ring_due_reminders();
    raise exception 'user can run the reminder timer';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.phone_links(fingerprint, user_id) values (repeat('a', 64), other);
    raise exception 'user can link a phone to another account';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.exams(name, day, user_id) values ('x', current_date, other);
    raise exception 'user can add an exam to another account';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from public.exams) = 0 and (select count(*) from public.phone_links) = 0, 'user can see other exams or phones';
  assert public.reminder_alerts_ready() = false, 'alerts promised without a timer';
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

-- A phone's key reads its owner's reminders and nothing else.
insert into public.phone_links(fingerprint, user_id) select encode(sha256(convert_to(repeat('k', 64), 'UTF8')), 'hex'), id from auth.users;
insert into public.orbit_items(user_id, title, due, repeat, later) select id, 'gym', now() + interval '1 day', 'week:1,4@07:00', array[now() + interval '3 days'] from auth.users;
set role anon;
do $$ declare got jsonb; begin
  got := public.phone_reminders(repeat('k', 64));
  assert jsonb_array_length(got) = 1 and got->0->>'title' = 'gym' and jsonb_array_length(got->0->'times') = 2, 'phone did not get its reminders';
  assert public.phone_reminders(repeat('x', 64)) is null and public.phone_reminders('') is null and public.phone_reminders(null) is null, 'wrong key accepted';
  assert public.phone_reminders(encode(sha256(convert_to(repeat('k', 64), 'UTF8')), 'hex')) is null, 'the stored fingerprint works as a key';
  assert (select count(*) from public.phone_links) = 0 and (select count(*) from public.exams) = 0, 'anonymous can read phones or exams';
end $$;
reset role;
do $$ begin
  insert into public.orbit_items(user_id, title, repeat) select id, 'bad', 'day@9; drop' from auth.users;
  raise exception 'bad repeat accepted';
exception when check_violation then null;
end $$;
delete from public.orbit_items where title = 'gym';

-- Reminder alerts: only due ones, only to their owner's devices, and only once.
do $$
declare me constant uuid := '00000000-0000-0000-0000-00000000000b';
  someone constant uuid := '00000000-0000-0000-0000-00000000000c';
  due_id uuid;
begin
  insert into auth.users values (someone);
  insert into public.push_devices(endpoint, user_id, p256dh, auth, public_key, private_key) values ('https://x/someone', someone, 'p', 'a', 'k', 's');
  insert into public.push_devices(endpoint, user_id, p256dh, auth, public_key, private_key, seen_at) values ('https://x/old', me, 'p', 'a', 'k', 's', now() - interval '61 days');
  insert into public.orbit_items(user_id, title, due) values (me, 'later', now() + interval '5 minutes'), (me, 'long ago', now() - interval '2 hours');
  perform public.ring_due_reminders();
  assert (select count(*) from net.calls) = 0, 'rang with nothing due';
  insert into public.orbit_items(user_id, title, due) values (me, 'rent', now()) returning id into due_id;
  perform public.ring_due_reminders();
  perform public.ring_due_reminders();
  assert (select count(*) from net.calls) = 1, 'did not ring exactly once';
  assert (select jsonb_array_length(body->'alerts') from net.calls) = 1, 'wrong number of devices';
  assert (select body->'alerts'->0->>'title' from net.calls) = 'rent', 'wrong reminder';
  assert (select body->'alerts'->0->>'endpoint' from net.calls) = 'https://x/' || me, 'sent to the wrong device';
  update public.orbit_items set title = 'rent!' where id = due_id;
  perform public.ring_due_reminders();
  assert (select count(*) from net.calls) = 1, 'renaming rang again';
  update public.orbit_items set due = now() - interval '1 second' where id = due_id;
  perform public.ring_due_reminders();
  assert (select count(*) from net.calls) = 2, 'moving it did not ring again';
  -- Repeats ring each time even when nobody ticks them, once each, and missed old ones stay quiet.
  insert into public.orbit_items(user_id, title, due, repeat, later) values (me, 'pill', now() - interval '1 day', 'day@09:00', array[now() - interval '1 minute', now() + interval '1 day']) returning id into due_id;
  perform public.ring_due_reminders();
  perform public.ring_due_reminders();
  assert (select count(*) from net.calls) = 3, 'repeat did not ring exactly once';
  assert (select cardinality(later) from public.orbit_items where id = due_id) = 1, 'old times were kept';
  update public.orbit_items set later = array[now() - interval '3 hours', now() + interval '1 day'] where id = due_id;
  perform public.ring_due_reminders();
  assert (select count(*) from net.calls) = 3 and (select cardinality(later) from public.orbit_items where id = due_id) = 1, 'a long-missed time rang';
  update public.orbit_items set due = now(), later = array[now(), now() + interval '1 day'] where id = due_id;
  perform public.ring_due_reminders();
  assert (select count(*) from net.calls) = 4 and (select jsonb_array_length(body->'alerts') from net.calls offset 3) = 1, 'rang twice at once';
  perform public.phone_reminders('x');
  insert into public.phone_links(fingerprint, user_id, seen_at) values (repeat('b', 64), me, now() - interval '91 days');
  perform public.ring_due_reminders();
  assert not exists (select 1 from public.phone_links where fingerprint = repeat('b', 64)), 'old phones are kept';
end $$;

-- Plans: limits hold, and nobody can change their own.
select set_config('test.uid', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
do $$ declare r jsonb; t text; begin
  assert (public.my_plan()->>'plan') = 'free', 'not free by default';
  for i in 1..10 loop assert (public.use_model('beam')->>'ok')::boolean, 'stopped too early'; end loop;
  r := public.use_model('beam');
  assert not (r->>'ok')::boolean and (r->>'limit')::int = 10, 'limit does not hold';
  assert (public.my_plan()->'models'->'beam'->>'used')::int = 10, 'refused answers are counted';
  assert public.use_model('other') is null, 'unknown model accepted';
  foreach t in array array[
    'insert into public.subscriptions values (auth.uid(), ''pro'', now() + interval ''9 years'')',
    'update public.model_use set used = 0', 'delete from public.model_use', 'update public.plan_limits set per_day = 9999',
    'select * from public.subscriptions', 'select public.give_back(auth.uid(), ''beam'')', 'select public.plan_of(auth.uid())'] loop
    begin execute t; raise exception 'allowed: %', t; exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;
set role service_role;
select public.give_back('00000000-0000-0000-0000-00000000000b', 'beam');
insert into public.subscriptions values ('00000000-0000-0000-0000-00000000000b', 'plus', now() + interval '30 days');
reset role;
set role authenticated;
do $$ begin
  assert (public.my_plan()->'models'->'beam'->>'used')::int = 9, 'answer was not given back';
  assert (public.my_plan()->>'plan') = 'plus' and (public.use_model('beam')->>'limit')::int = 40, 'paid plan not used';
end $$;
reset role;
update public.subscriptions set until = now() - interval '1 second';
set role authenticated;
do $$ begin assert (public.my_plan()->>'plan') = 'free', 'plan outlives its end'; end $$;
select set_config('test.uid', '00000000-0000-0000-0000-00000000000c', false);
do $$ begin assert (public.my_plan()->'models'->'beam'->>'used')::int = 0, 'sees another account'; end $$;
select set_config('test.uid', '', false);
do $$ begin assert public.my_plan() is null and public.use_model('beam') is null, 'works without an account'; end $$;
reset role;
set role anon;
do $$ begin perform public.use_model('beam'); raise exception 'anonymous can use plans'; exception when insufficient_privilege then null; end $$;
reset role;
\echo SECURITY_TESTS_PASSED
