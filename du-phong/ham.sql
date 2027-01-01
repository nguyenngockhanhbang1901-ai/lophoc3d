-- Chỉ có ở web dự phòng: ba hàm để trang "Nạp bản sao lưu" đưa dữ liệu trở lại.
-- Chỉ khóa máy chủ (service_role) gọi được.

create or replace function public.du_phong_xoa_het() returns void
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  select string_agg(format('public.%I', tablename), ', ') into t
  from pg_catalog.pg_tables where schemaname = 'public';
  execute 'truncate table ' || t || ' restart identity cascade';
end $$;

create or replace function public.du_phong_nap(bang text, dong jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  cot text;
  khoa text;
  n integer;
begin
  -- only the columns the rows name and the table still has; computed columns make themselves
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into cot
  from pg_catalog.pg_attribute a
  where a.attrelid = pg_catalog.to_regclass(format('public.%I', bang))
    and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    and (dong -> 0) ? a.attname;
  if cot is null then raise exception 'Không có bảng hoặc cột phù hợp: %', bang; end if;
  select string_agg(quote_ident(a.attname), ', ') into khoa
  from pg_catalog.pg_index i
  join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
  where i.indrelid = pg_catalog.to_regclass(format('public.%I', bang)) and i.indisprimary;
  -- the same rows sent twice (the line dropped before the answer came) change nothing
  execute format(
    'insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict (%s) do nothing',
    bang, cot, cot, bang, khoa) using dong;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.du_phong_xong() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  n bigint;
  kq jsonb := '{}';
begin
  -- numbers given by the database go on after the highest one put back
  for r in
    select c.relname as t, a.attname as c,
           pg_catalog.pg_get_serial_sequence(format('public.%I', c.relname), a.attname) as s
    from pg_catalog.pg_class c
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and pg_catalog.pg_get_serial_sequence(format('public.%I', c.relname), a.attname) is not null
  loop
    execute format('select coalesce(max(%I), 0) from public.%I', r.c, r.t) into n;
    perform pg_catalog.setval(r.s, greatest(n, 1), n > 0);
  end loop;
  for r in select tablename as t from pg_catalog.pg_tables where schemaname = 'public' loop
    execute format('select count(*) from public.%I', r.t) into n;
    kq := kq || jsonb_build_object(r.t, n);
  end loop;
  return kq;
end $$;

revoke all on function public.du_phong_xoa_het() from public, anon, authenticated;
revoke all on function public.du_phong_nap(text, jsonb) from public, anon, authenticated;
revoke all on function public.du_phong_xong() from public, anon, authenticated;
grant execute on function public.du_phong_xoa_het() to service_role;
grant execute on function public.du_phong_nap(text, jsonb) to service_role;
grant execute on function public.du_phong_xong() to service_role;
