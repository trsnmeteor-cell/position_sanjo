-- 0001_floor_board.sql の適用後に実行してください。
begin;

create function public.floor_board_save_positions(changes jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  expected integer;
  saved jsonb;
begin
  if not exists (select 1 from public.floor_board_members where role = 'editor') then
    raise insufficient_privilege using message = 'editing not allowed';
  end if;
  if changes is null or jsonb_typeof(changes) <> 'array' then
    raise sqlstate 'PT400' using message = 'invalid position changes';
  end if;
  expected := jsonb_array_length(changes);
  if expected < 1 or expected > 500 then
    raise sqlstate 'PT400' using message = 'invalid position count';
  end if;

  with incoming as (
    select * from jsonb_to_recordset(changes) as c(id uuid, version bigint, zone text, x double precision, y double precision)
  ), updated as (
    update public.floor_board_pins p set zone=c.zone, x=c.x, y=c.y
    from incoming c where p.id=c.id and p.version=c.version
    and ((p.zone='photo' and c.zone='photo') or (p.zone in ('1f','3f') and c.zone in ('1f','3f')))
    returning p.*
  ) select coalesce(jsonb_agg(to_jsonb(updated)), '[]'::jsonb) into saved from updated;

  if jsonb_array_length(saved) <> expected then
    raise sqlstate 'PT409' using message = 'positions changed on another device';
  end if;
  return saved;
end;
$$;
revoke all on function public.floor_board_save_positions(jsonb) from public, anon, authenticated;
grant execute on function public.floor_board_save_positions(jsonb) to authenticated;

commit;
