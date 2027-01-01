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
do $$ declare t text; begin
  foreach t in array array[
    'insert into public.subscriptions values (auth.uid(), ''pro'', now() + interval ''9 years'')',
    'update public.ai_use set spent = 0', 'delete from public.ai_use', 'update public.plans set month = 999999999',
    'select * from public.subscriptions', 'select * from public.ai_use', 'select public.plan_of(auth.uid())', 'select public.plan_state(auth.uid())',
    'select public.spend_ai(auth.uid(), ''beam'', 1)', 'select public.settle_ai(auth.uid(), ''2027-01-01 free'', -999999)',
    'select * from public.jobs', 'insert into public.jobs (user_id, session_id, title, model, hold, on_day) values (auth.uid(), ''s'', ''t'', ''halo'', 1, ''x'')',
    'select public.close_job(gen_random_uuid(), 0)', 'select public.reopen_job(gen_random_uuid(), 1, ''x'', '''', 0)'] loop
    begin execute t; raise exception 'allowed: %', t; exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;
set role service_role;
do $$ declare b uuid := '00000000-0000-0000-0000-00000000000b'; c uuid := '00000000-0000-0000-0000-00000000000c'; r jsonb; begin
  assert (public.plan_state(b)->>'plan') = 'free', 'not free by default';
  r := public.spend_ai(b, 'halo', 100);
  assert r->>'why' = 'plan' and r->>'needs' = 'plus', 'free can use a paid model';
  assert public.spend_ai(b, 'beam', -5) is null and public.spend_ai(b, 'beam', 0) is null, 'negative cost accepted';
  r := public.spend_ai(b, 'beam', 10000);
  assert (r->>'ok')::boolean, 'free can not use Beam';
  assert public.spend_ai(b, 'beam', 5000)->>'why' = 'today', 'daily limit does not hold';
  perform public.settle_ai(b, r->>'day', 2000 - 10000);
  assert (public.plan_state(b)->>'today')::int = 17, 'real cost not used';
  assert (public.spend_ai(b, 'beam', 5000)->>'ok')::boolean, 'money was not released';
  assert (public.plan_state(c)->>'today')::int = 0, 'sees another account';
  insert into public.subscriptions values (b, 'plus', now() + interval '30 days');
  assert (public.plan_state(b)->>'plan') = 'plus' and (public.plan_state(b)->>'month')::int = 0, 'free use counts against a paid plan';
  assert (public.spend_ai(b, 'halo', 400000)->>'ok')::boolean, 'paid plan not used';
end $$;
reset role;
-- A job gives back what it did not use, once, and can go on for another round.
do $$ declare b uuid := '00000000-0000-0000-0000-00000000000b'; r jsonb; j uuid; before bigint; begin
  select sum(spent) into before from public.ai_use where user_id = b and plan = 'plus';
  r := public.spend_ai(b, 'job', 800000);
  insert into public.jobs (user_id, session_id, title, model, hold, on_day) values (b, 's1', 't', 'halo', 800000, r->>'day') returning id into j;
  assert public.spend_ai(b, 'job', 400000)->>'why' = 'today', 'jobs pass the daily limit';
  perform public.close_job(j, 300000);
  perform public.close_job(j, 0);
  assert (select sum(spent) from public.ai_use where user_id = b and plan = 'plus') = before + 300000, 'job settled wrong or twice';
  assert public.reopen_job(j, 400000, r->>'day', 'm', 30) and not public.reopen_job(j, 400000, r->>'day', 'm', 30), 'job opened twice';
  perform public.close_job(j, 0);
  update public.ai_use set spent = before where user_id = b and plan = 'plus';
  delete from public.jobs where id = j;
  assert public.spend_ai('00000000-0000-0000-0000-00000000000c', 'job', 1)->>'needs' = 'plus', 'free can start jobs';
end $$;
insert into public.ai_use select '00000000-0000-0000-0000-00000000000b', public.plan_day() - n, 'plus', 1220000 from generate_series(1, 5) n;
do $$ declare b uuid := '00000000-0000-0000-0000-00000000000b'; begin
  assert public.spend_ai(b, 'spark', 40000)->>'why' = 'month', '30 day limit does not hold';
  update public.ai_use set day = day - 30 where user_id = b and day < public.plan_day() and plan = 'plus';
  assert (public.spend_ai(b, 'spark', 40000)->>'ok')::boolean, 'old use still counts';
  update public.subscriptions set until = now() - interval '1 second';
  assert (public.plan_state(b)->>'plan') = 'free', 'plan outlives its end';
  update public.ai_use set spent = 199000 where user_id = b and plan = 'free';
  assert public.spend_ai('00000000-0000-0000-0000-00000000000c', 'spark', 2000)->>'why' = 'busy', 'free accounts have no shared limit';
  -- A plan must never be able to use more than half of what it brings in (GST 18%, payment fee 2.36%, 100 rupees to the dollar).
  assert not exists (select 1 from public.plans where price > 0 and month / 10000.0 > 0.55 * (price / 1.18 - price * 0.0236)), 'a plan can lose money';
end $$;
\echo SECURITY_TESTS_PASSED

-- Limits: counted for the signed-in person only, and not reachable any other way.
reset role;
reset test.uid;
insert into auth.users values ('00000000-0000-0000-0000-0000000000c1'), ('00000000-0000-0000-0000-0000000000c2');
set role anon;
do $$ begin
  begin perform public.take_turn('chat'); raise exception 'anonymous can use turns'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000c1';
do $$ declare r jsonb; begin
  begin perform 1 from public.api_turns; raise exception 'user can read the counters'; exception when insufficient_privilege then null; end;
  begin update public.api_turns set today = 0; raise exception 'user can reset a counter'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.api_days; raise exception 'user can read the total'; exception when insufficient_privilege then null; end;
  assert public.take_turn('made-up') is null, 'unknown kinds are counted';
  r := public.take_turn('chat'); r := public.take_turn('chat'); r := public.take_turn('image');
  assert (r->>'minute')::int = 1 and (r->>'kind')::int = 1 and (r->>'day')::int = 3 and (r->>'everyone')::int = 3, 'turns counted wrong: ' || r;
  for i in 1..1100 loop r := public.take_turn('chat'); end loop;
  assert (r->>'day')::int = 1103 and (r->>'everyone')::int = 1000, 'one person can use up the limit for everyone: ' || r;
  begin
    insert into public.nodes(user_id, name) select auth.uid(), 'x' from generate_series(1, 201);
    raise exception 'no cap on projects';
  exception when raise_exception then assert sqlerrm like 'You have reached%', sqlerrm; end;
  begin
    insert into public.memories(user_id, content) values (auth.uid(), repeat('x', 17000000));
    raise exception 'no cap on size';
  exception when raise_exception then assert sqlerrm like 'This is too big%', sqlerrm; end;
  insert into public.memories(user_id, content) values (auth.uid(), 'small');
  begin
    update public.memories set content = repeat('x', 17000000) where user_id = auth.uid();
    raise exception 'size cap can be passed with a change';
  exception when raise_exception then assert sqlerrm like 'This is too big%', sqlerrm; end;
  begin
    insert into public.memories(user_id, content) select auth.uid(), repeat('x', 10000000) from generate_series(1, 11);
    raise exception 'no cap on a day';
  exception when raise_exception then assert sqlerrm like 'You have saved a lot%', sqlerrm; end;
end $$;
set test.uid = '00000000-0000-0000-0000-0000000000c2';
do $$ begin assert (public.take_turn('chat')->>'day')::int = 1, 'limits are shared between people'; end $$;
reset role;
select 'LIMIT_TESTS_PASSED';

-- The owner's page: only for an owner, and nobody can become one from the app.
set role anon;
do $$ begin
  begin perform public.owner_report(); raise exception 'anonymous can open the owner page'; exception when insufficient_privilege then null; end;
  begin perform public.is_owner(); raise exception 'anonymous can ask who is owner'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000c2';
do $$ declare one constant uuid := '00000000-0000-0000-0000-0000000000c1'; begin
  assert not public.is_owner(), 'everyone is an owner';
  begin perform public.owner_report(); raise exception 'any user can open the owner page'; exception when insufficient_privilege then null; end;
  begin perform public.owner_block(one, true); raise exception 'any user can block'; exception when insufficient_privilege then null; end;
  begin insert into public.owners values (auth.uid()); raise exception 'a user can become owner'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.blocked; raise exception 'a user can read the block list'; exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.owners values ('00000000-0000-0000-0000-0000000000c2');
update auth.users set email = 'One@x.test' where id = '00000000-0000-0000-0000-0000000000c1';
set role authenticated;
do $$ declare r jsonb; one constant uuid := '00000000-0000-0000-0000-0000000000c1'; begin
  r := public.owner_report();
  assert (r->>'active_today')::int = 2 and (r->>'asked_today')::int = 1001, 'wrong totals: ' || r;
  assert r->'list'->0->>'id' = one::text and (r->'list'->0->>'asked')::int = 1103, 'heaviest user is not first: ' || (r->'list'->0);
  assert jsonb_array_length(r->'plans') = 3, 'plans missing';
  assert jsonb_array_length(public.owner_report('one@X')->'list') = 1, 'search does not work';
  assert jsonb_array_length(public.owner_report('%')->'list') = 0, 'search signs are not plain text';
  begin perform public.owner_block(auth.uid(), true); raise exception 'owner can block an owner'; exception when raise_exception then assert sqlerrm like 'An owner%', sqlerrm; end;
  perform public.owner_block(one, true);
  assert (public.owner_report('one')->'list'->0->>'blocked')::boolean, 'block not shown';
end $$;
set test.uid = '00000000-0000-0000-0000-0000000000c1';
do $$ begin assert (public.take_turn('chat')->>'blocked')::boolean, 'blocked person still gets answers'; end $$;
set test.uid = '00000000-0000-0000-0000-0000000000c2';
select public.owner_block('00000000-0000-0000-0000-0000000000c1', false);
set test.uid = '00000000-0000-0000-0000-0000000000c1';
do $$ begin assert public.take_turn('chat')->>'day' is not null, 'unblocking does not work'; end $$;
reset role;
select 'OWNER_TESTS_PASSED';

-- Jobs: uploads and the list of running jobs are only for the server, and the timer calls only when there is something to look at.
set role authenticated;
do $$ begin
  begin perform 1 from public.job_uploads; raise exception 'a user can read uploads'; exception when insufficient_privilege then null; end;
  begin insert into public.job_uploads values ('file_x', auth.uid(), 1); raise exception 'a user can claim a file'; exception when insufficient_privilege then null; end;
  begin perform public.jobs_to_check(); raise exception 'a user can list all jobs'; exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from net.calls; delete from public.jobs;
select public.ring_due_reminders();
do $$ begin assert not exists (select 1 from net.calls where url like '%/job/done'), 'the site is called for nothing'; end $$;
insert into public.jobs (user_id, session_id, title, model, hold, on_day) values ('00000000-0000-0000-0000-0000000000c1', 'sesn_z', 'z', 'lumen', 1, 'x');
select public.ring_due_reminders();
set role service_role;
do $$ declare j uuid; begin
  assert (select count(*) from public.jobs_to_check()) = 0, 'a new job is looked at too soon';
  update public.jobs set checked_at = now() - interval '1 minute' returning id into j;
  assert (select count(*) from public.jobs_to_check()) = 1, 'a running job is not looked at';
  assert (select count(*) from public.jobs_to_check()) = 0, 'a job can be looked at again and again';
  update public.jobs set checked_at = now() - interval '1 minute', check_until = null;
  assert (select count(*) from public.jobs_to_check()) = 0, 'a known job is still looked at';
  update public.jobs set open = false;
  perform public.reopen_job(j, 1, 'x', 'm', 1);
  assert (select check_until > now() + interval '5 hours' from public.jobs where id = j), 'the next round has no alert';
  perform 1 from public.push_devices;
end $$;
reset role;
do $$ begin assert (select count(*) from net.calls where url like '%/job/done') = 1, 'the site is not told to look'; end $$;
select 'JOB_TESTS_PASSED';
