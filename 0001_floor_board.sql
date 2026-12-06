-- 初回の共有ボード設定。SQL Editorでこのファイルを先に実行してください。
begin;

create table public.floor_board_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('editor','viewer'))
);

create table public.floor_board_pins (
  id uuid primary key,
  name text not null check (char_length(btrim(name)) between 1 and 24),
  zone text not null check (zone in ('1f','3f','photo')),
  x double precision not null check (x between 0 and 1),
  y double precision not null check (y between 0 and 1),
  version bigint not null default 1
);

create table public.floor_board_background (
  id smallint primary key check (id=1),
  data text check (data is null or (octet_length(data)<=5592500 and data ~ '^data:image/(png|jpeg|webp|avif|gif);base64,[A-Za-z0-9+/]+={0,2}$')),
  version bigint not null default 1
);
insert into public.floor_board_background(id) values (1);

create function public.floor_board_increment_version() returns trigger
language plpgsql set search_path = '' as $$
begin new.version := old.version+1; return new; end;
$$;
revoke all on function public.floor_board_increment_version() from public, anon, authenticated;
create trigger floor_board_pin_version before update on public.floor_board_pins for each row execute function public.floor_board_increment_version();
create trigger floor_board_image_version before update on public.floor_board_background for each row execute function public.floor_board_increment_version();

alter table public.floor_board_members enable row level security;
alter table public.floor_board_pins enable row level security;
alter table public.floor_board_background enable row level security;
revoke all on public.floor_board_members, public.floor_board_pins, public.floor_board_background from public, anon, authenticated;
grant select on public.floor_board_members, public.floor_board_pins, public.floor_board_background to authenticated;
grant insert(id,name,zone,x,y), update(name,zone,x,y), delete on public.floor_board_pins to authenticated;
grant update(data) on public.floor_board_background to authenticated;

create policy member_self_read on public.floor_board_members for select to authenticated using (user_id=(select auth.uid()));
create policy pins_read on public.floor_board_pins for select to authenticated using ((select exists(select 1 from public.floor_board_members)));
create policy pins_insert on public.floor_board_pins for insert to authenticated with check ((select exists(select 1 from public.floor_board_members where role='editor')));
create policy pins_update on public.floor_board_pins for update to authenticated using ((select exists(select 1 from public.floor_board_members where role='editor'))) with check ((select exists(select 1 from public.floor_board_members where role='editor')));
create policy pins_delete on public.floor_board_pins for delete to authenticated using ((select exists(select 1 from public.floor_board_members where role='editor')));
create policy background_read on public.floor_board_background for select to authenticated using ((select exists(select 1 from public.floor_board_members)));
create policy background_update on public.floor_board_background for update to authenticated using ((select exists(select 1 from public.floor_board_members where role='editor'))) with check ((select exists(select 1 from public.floor_board_members where role='editor')));

create function public.floor_board_snapshot(known_image_version bigint default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'role',(select role from public.floor_board_members where user_id=(select auth.uid())),
    'pins',coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from public.floor_board_pins p),'[]'::jsonb),
    'background',(select case when b.version=known_image_version then jsonb_build_object('version',b.version)
      else jsonb_build_object('version',b.version,'data',b.data) end from public.floor_board_background b where id=1)
  );
$$;
revoke all on function public.floor_board_snapshot(bigint) from public, anon, authenticated;
grant execute on function public.floor_board_snapshot(bigint) to authenticated;

commit;
