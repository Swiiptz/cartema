-- CARTEMA — reprise après la coupure du 27/11 (quota Supabase épuisé) et calendrier de l'Avent (10/12/2026).
--  * Séries de connexion : les jours de la coupure ne cassent pas la série. Un trou est pardonné si tous les jours
--    manqués tombent dans la pause (27/11 → 14/12, Paris) : le joueur qui revient d'ici le 15/12 garde sa série.
--  * Compensation selon la durée de la coupure : par jour sans jeu (du 28/11 à la veille de l'application de cette
--    migration, jour de la reprise), 4 boosters (le double des deux créneaux gratuits de 06 h et 18 h) et 100 Deniers
--    (quatre fois le bonus quotidien). Pour chaque compte créé avant la coupure, avec une fenêtre d'explication (player_notices « outage »).
--  * Calendrier de l'Avent : 24 cases (public.advent_days), une récompense par jour (Deniers, boosters, carte d'une
--    rareté et d'une finition). Une case s'ouvre à partir de son jour et reste à prendre jusqu'au 31/12 :
--    les 10 premiers jours, passés pendant la coupure, sont donc tous à prendre à la reprise.
--    Carte « au choix » (card_choice) : le joueur choisit le personnage, de la rareté donnée, dans la finition donnée.
--    Sinon, carte tirée au hasard parmi les personnages publiés des éditions dont l'album est publié (jamais une édition
--    cachée), hors cartes uniques ; la finition Neige ne vient que des éditions Neige.

-- ---------------------------------------------------------------- Séries : pause pendant la coupure
create or replace function private.streak_pause() returns daterange
language sql immutable set search_path = '' as $$ select daterange('2026-11-27', '2026-12-14', '[]') $$;
revoke execute on function private.streak_pause() from public, anon, authenticated;

create or replace function private.touch_login_streak(p_owner uuid, p_at timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (p_at at time zone 'Europe/Paris')::date;
  v_settings jsonb := (private.active_settings()).settings;
  v_every integer := coalesce((v_settings->>'streak_booster_every')::int, 0);
  v_count integer := coalesce((v_settings->>'streak_booster_count')::int, 0);
  v_pause daterange := private.streak_pause();
  v_streak integer;
  v_best integer;
  v_boosters integer := 0;
begin
  if exists (select 1 from public.profiles where id = p_owner and login_streak_day = v_today) then return null; end if;
  -- La série continue si hier est compté, ou si tous les jours manqués tombent dans la pause.
  update public.profiles
     set login_streak = case when login_streak_day = v_today - 1
                               or (login_streak_day + 1 >= lower(v_pause) and v_today - 1 < upper(v_pause) and login_streak_day < v_today)
                             then login_streak + 1 else 1 end,
         login_streak_best = greatest(login_streak_best,
                             case when login_streak_day = v_today - 1
                                    or (login_streak_day + 1 >= lower(v_pause) and v_today - 1 < upper(v_pause) and login_streak_day < v_today)
                                  then login_streak + 1 else 1 end),
         login_streak_day = v_today
   where id = p_owner and login_streak_day is distinct from v_today
   returning login_streak, login_streak_best into v_streak, v_best;
  if not found then return null; end if;
  if v_every > 0 and v_count > 0 and v_streak % v_every = 0 then
    update public.booster_balances set purchased_count = purchased_count + v_count, updated_at = now() where owner_id = p_owner;
    insert into public.booster_grants (owner_id, source, pool, quantity) values (p_owner, 'reward', 'purchased', v_count);
    v_boosters := v_count;
  end if;
  return jsonb_build_object('streak', v_streak, 'best', v_best, 'boosters', v_boosters);
end $$;
revoke execute on function private.touch_login_streak(uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------- Compensation, une fois
do $$
declare
  v_days integer := greatest((now() at time zone 'Europe/Paris')::date - date '2026-11-28', 1);
  v_boosters integer := 4 * v_days;
  v_deniers integer := 100 * v_days;
  r record;
begin
  for r in select p.id, p.login_streak from public.profiles p where p.created_at < '2026-11-28' loop
    update public.booster_balances set purchased_count = purchased_count + v_boosters, updated_at = now() where owner_id = r.id;
    insert into public.booster_grants (owner_id, source, pool, quantity) values (r.id, 'admin', 'purchased', v_boosters);
    perform private.apply_wallet_delta(r.id, v_deniers, 'outage', null, null, 'outage:2026-11');
    insert into public.player_notices (owner_id, kind, payload)
      values (r.id, 'outage', jsonb_build_object('days', v_days, 'boosters', v_boosters, 'deniers', v_deniers, 'streak', r.login_streak));
  end loop;
end $$;

-- ---------------------------------------------------------------- Calendrier de l'Avent
create table public.advent_days (
  day integer primary key check (day between 1 and 24),
  deniers integer not null default 0 check (deniers >= 0),
  boosters integer not null default 0 check (boosters >= 0),
  card_rarity public.rarity,
  card_finish public.finish,
  card_choice boolean not null default false,
  check (deniers > 0 or boosters > 0 or card_rarity is not null),
  check ((card_rarity is null) = (card_finish is null)),
  check (not card_choice or card_rarity is not null)
);
alter table public.advent_days enable row level security;

create table public.advent_claims (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  day integer not null references public.advent_days(day),
  character_id uuid references public.characters(id),
  claimed_at timestamptz not null default now(),
  primary key (owner_id, day)
);
alter table public.advent_claims enable row level security;

insert into public.advent_days (day, deniers, boosters, card_rarity, card_finish, card_choice) values
  ( 1, 500, 2, null, null, false),
  ( 2, 0, 4, null, null, false),
  ( 3, 0, 0, 'Rare', 'Dorée', false),
  ( 4, 800, 2, null, null, false),
  ( 5, 0, 0, 'Très rare', 'Dorée', true),
  ( 6, 0, 6, null, null, false),
  ( 7, 0, 1, 'Épique', 'Standard', false),
  ( 8, 1000, 3, null, null, false),
  ( 9, 0, 1, 'Rare', 'Neige', false),
  (10, 0, 2, 'Très rare', 'Sanglante', true),
  (11, 0, 5, null, null, false),
  (12, 0, 0, 'Épique', 'Dorée', true),
  (13, 1500, 3, null, null, false),
  (14, 0, 1, 'Très rare', 'Neige', true),
  (15, 0, 8, null, null, false),
  (16, 0, 0, 'Légendaire', 'Standard', false),
  (17, 2000, 3, null, null, false),
  (18, 0, 0, 'Épique', 'Neige', true),
  (19, 0, 4, 'Rare', 'Sanglante', false),
  (20, 0, 0, 'Légendaire', 'Dorée', true),
  (21, 3000, 3, null, null, false),
  (22, 0, 10, null, null, false),
  (23, 0, 2, 'Épique', 'Sanglante', true),
  (24, 0, 10, 'Mythique', 'Neige', true);

-- Jour de l'Avent ouvert à cette date (0 avant le 1/12, 24 du 24 au 31/12, null après : calendrier fermé).
create or replace function private.advent_today(p_at timestamptz default now()) returns integer
language sql stable set search_path = '' as $$
  select case when d < date '2026-12-01' then 0 when d > date '2026-12-31' then null
              else least(extract(day from d)::int, 24) end
    from (select (p_at at time zone 'Europe/Paris')::date as d) x
$$;
revoke execute on function private.advent_today(timestamptz) from public, anon, authenticated;

create or replace function public.get_advent() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_player();
  v_today integer := private.advent_today();
begin
  return jsonb_build_object(
    'today', v_today,
    'days', (select jsonb_agg(jsonb_build_object(
                'day', d.day,
                'open', coalesce(d.day <= v_today, false),
                'claimed', c.day is not null,
                -- Récompense dévoilée une fois la case ouverte.
                'deniers', case when d.day <= v_today then d.deniers end,
                'boosters', case when d.day <= v_today then d.boosters end,
                'rarity', case when d.day <= v_today then d.card_rarity end,
                'finish', case when d.day <= v_today then d.card_finish end,
                'choice', d.card_choice,
                -- Personnages proposés pour une case « au choix » ouverte et pas encore prise.
                'choices', case when d.card_choice and d.day <= v_today and c.day is null then
                  (select jsonb_agg(jsonb_build_object('id', ch.id, 'name', ch.name,
                                                       'code', e.prefix || '-' || lpad(ch.number::text, 3, '0'))
                                    order by e.prefix, ch.number)
                     from public.characters ch join public.editions e on e.id = ch.edition_id
                    where ch.status = 'published' and not ch.is_unique and ch.rarity = d.card_rarity
                      and e.album_published and e.archived_at is null
                      and (d.card_finish <> 'Neige' or e.snow_finish)) end,
                'card', case when c.character_id is not null then
                          (select jsonb_build_object('name', ch.name, 'code', e.prefix || '-' || lpad(ch.number::text, 3, '0'))
                             from public.characters ch join public.editions e on e.id = ch.edition_id
                            where ch.id = c.character_id) end)
              order by d.day)
               from public.advent_days d
               left join public.advent_claims c on c.owner_id = v_uid and c.day = d.day));
end $$;

create or replace function public.claim_advent_day(p_day integer, p_character_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_player();
  v_today integer := private.advent_today();
  v_def public.advent_days;
  v_character uuid;
  v_card jsonb;
begin
  select * into v_def from public.advent_days where day = p_day;
  if not found or v_today is null or p_day > v_today then raise exception 'advent_closed'; end if;
  insert into public.advent_claims (owner_id, day) values (v_uid, p_day) on conflict do nothing;
  if not found then raise exception 'advent_already_claimed'; end if;
  if v_def.deniers > 0 then
    perform private.apply_wallet_delta(v_uid, v_def.deniers, 'advent', 'advent', null, 'advent:' || p_day);
  end if;
  if v_def.boosters > 0 then
    update public.booster_balances set purchased_count = purchased_count + v_def.boosters, updated_at = now()
     where owner_id = v_uid;
    insert into public.booster_grants (owner_id, source, pool, quantity) values (v_uid, 'reward', 'purchased', v_def.boosters);
  end if;
  if v_def.card_rarity is not null then
    select c.id into v_character
      from public.characters c join public.editions e on e.id = c.edition_id
     where c.status = 'published' and not c.is_unique and c.rarity = v_def.card_rarity
       and e.album_published and e.archived_at is null
       and (v_def.card_finish <> 'Neige' or e.snow_finish)
       and (not v_def.card_choice or c.id = p_character_id)
     order by random() limit 1;
    if v_def.card_choice and v_character is null then raise exception 'advent_invalid_choice'; end if;
    if v_character is not null then
      insert into public.inventory_items (owner_id, character_id, finish) values (v_uid, v_character, v_def.card_finish);
      insert into public.discoveries (owner_id, character_id) values (v_uid, v_character) on conflict do nothing;
      insert into public.finish_discoveries (owner_id, character_id, finish) values (v_uid, v_character, v_def.card_finish)
        on conflict do nothing;
      update public.advent_claims set character_id = v_character where owner_id = v_uid and day = p_day;
      select jsonb_build_object('name', c.name, 'code', e.prefix || '-' || lpad(c.number::text, 3, '0'),
                                'rarity', c.rarity, 'finish', v_def.card_finish)
        into v_card from public.characters c join public.editions e on e.id = c.edition_id where c.id = v_character;
    end if;
  end if;
  return jsonb_build_object('day', p_day, 'deniers', v_def.deniers, 'boosters', v_def.boosters, 'card', v_card);
end $$;

revoke execute on function public.get_advent(), public.claim_advent_day(integer, uuid) from public, anon;
grant execute on function public.get_advent(), public.claim_advent_day(integer, uuid) to authenticated;
