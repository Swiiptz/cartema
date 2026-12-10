-- CARTEMA — Alban Hawass (ANE-225) passe de Commun à Peu commun (10/12/2026), merci pour son don Ko-fi.
-- Même mécanisme que 20261022300000_rarity_change : les exemplaires possédés suivent, l'historique
-- des tirages garde la rareté du moment, pas de notification. Rien à faire sur une base sans cette carte (tests).
select private.change_character_rarity(c.id, 'Peu commun', 'Alban Hawass passe en Peu commun : merci pour son don Ko-fi (10/12/2026)')
  from public.characters c join public.editions e on e.id = c.edition_id
 where e.prefix = 'ANE' and c.number = 225 and c.name = 'Alban Hawass' and c.rarity = 'Commun';
