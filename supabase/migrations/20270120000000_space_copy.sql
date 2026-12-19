-- IA redesign polish (19 Dec 2026): channel topic copy follows the renamed space. Copy only; guarded so staff edits stay.
update public.circle_channels set topic = 'Anything about growing your confidence and skills.'
 where circle_id = 'global-growth' and slug = 'general' and topic = 'Anything about Global Growth Circle.';
