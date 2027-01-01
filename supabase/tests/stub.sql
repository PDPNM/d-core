-- Minimal stand-in for Supabase's auth layer, for testing schema.sql on plain Postgres.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users(id uuid primary key, email text, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated;
-- Stand-in for pg_net: remembers calls instead of sending them.
create schema net;
create table net.calls(url text, body jsonb);
create function net.http_post(url text, body jsonb, timeout_milliseconds int) returns bigint language sql
  as $$ insert into net.calls values (url, body); select 1::bigint $$;
