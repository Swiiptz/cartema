-- Points bonus du concours : changement fait à la main en production (éditeur SQL), reporté ici
-- pour que le serveur auto-hébergé ait exactement la même structure. Sans effet sur l'ancienne base.
-- Points ajoutés à la main par l'admin pour une participation (entre -100 et 100).
alter table public.contest_entries add column if not exists bonus_points integer not null default 0
  constraint contest_entries_bonus_points_check check (bonus_points between -100 and 100);

create or replace function private.contest_ranking(p_contest uuid)
returns table (author_id uuid, handle text, leads bigint, selected bigint, drawings bigint, points bigint, place bigint)
language sql stable security definer set search_path = '' as $$
  -- Points multipliés par carte : Mythique ×3, sinon carte à privilégier ×2 (sans cumul).
  with l as (select t.author_id, count(*) as leads,
               sum(private.contest_card_multiplier(p_contest, t.character_id)) as lead_points
          from private.contest_tally(p_contest) t where t.in_lead group by t.author_id),
  a as (
    select e.author_id,
           count(*) filter (where e.selected is not null and e.hidden_at is null) as selected,
           coalesce(sum(private.contest_card_multiplier(p_contest, e.character_id)
                        * case when e.half_point then 0.5 else 1 end)
                    filter (where e.selected is not null and e.hidden_at is null), 0) as selected_points,
           count(*) filter (where e.real_drawing and e.hidden_at is null) as drawings,
           coalesce(sum(e.bonus_points) filter (where e.hidden_at is null), 0) as bonus
      from public.contest_entries e where e.contest_id = p_contest group by e.author_id),
  p as (select a.author_id, coalesce(l.leads, 0) as leads, a.selected, a.drawings,
               -- Demi-points des versions alternatives : arrondi au supérieur sur le total du joueur.
               ceil(coalesce(l.lead_points, 0) + a.selected_points + a.drawings + a.bonus)::bigint as points
          from a left join l on l.author_id = a.author_id)
  select p.author_id, pr.handle, p.leads, p.selected, p.drawings, p.points,
         rank() over (order by p.points desc) as place
    from p join public.profiles pr on pr.id = p.author_id
   where p.points > 0
   order by p.points desc, pr.handle
$$;
