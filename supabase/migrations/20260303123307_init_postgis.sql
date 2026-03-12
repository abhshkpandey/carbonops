-- Enable PostGIS extension for geometry/geography types
create extension if not exists postgis schema extensions;

-- Create the carbon projects root table
create table public.carbon_projects (
    id uuid default gen_random_uuid() primary key,
    name text not null,
    geom extensions.geography(POLYGON, 4326),
    risk_results jsonb default '{}'::jsonb not null,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable RLS (standard practice, can open up policies later)
alter table public.carbon_projects enable row level security;
