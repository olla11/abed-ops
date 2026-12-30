-- Référence facultative de la note de service de la Direction Exécutive
-- (ex. « n° 012/2026/DE du 18 décembre 2026 »), citée dans l'email.
alter table public.conges_collectifs add column reference_note text;
