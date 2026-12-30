-- Congés collectifs (ex. fermeture de fin d'année) : une ligne ici, et un
-- congé approuvé par personne dans conges (conge_collectif_id) pour que le
-- congé apparaisse partout (Mes congés, tableau de bord RH, badgeage).
create table public.conges_collectifs (
  id uuid primary key default gen_random_uuid(),
  titre text not null,
  date_debut date not null,
  date_fin date not null,
  nb_jours numeric not null default 0,
  type_conge_id uuid references public.types_conge(id),
  decompter boolean not null default false,
  nb_personnes int not null default 0,
  cree_par uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint conges_collectifs_dates check (date_fin >= date_debut)
);

alter table public.conges_collectifs enable row level security;

-- Lisible par tout le personnel connecté ; écriture uniquement côté serveur
-- (service role), après contrôle du rôle dans l'API.
create policy conges_collectifs_lecture on public.conges_collectifs
  for select to authenticated using (true);

grant select, insert, update, delete on public.conges_collectifs to authenticated;
grant select, insert, update, delete on public.conges_collectifs to service_role;

alter table public.conges
  add column conge_collectif_id uuid references public.conges_collectifs(id) on delete cascade;
create index conges_conge_collectif_id_idx on public.conges (conge_collectif_id);
