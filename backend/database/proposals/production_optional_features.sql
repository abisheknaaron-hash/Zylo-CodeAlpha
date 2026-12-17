-- PROPOSAL ONLY. This file is deliberately outside the active migration directory.
-- Review, back up, and approve before applying any statements to a database.
-- All foreign keys target the verified production UUID columns.

alter table public.products
  add column if not exists brand text,
  add column if not exists original_price numeric(12,2);

create table if not exists public.saved_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  full_name varchar(200) not null,
  email varchar(320) not null,
  phone varchar(40) not null,
  address varchar(500) not null,
  city varchar(160) not null,
  state varchar(160) not null,
  pin varchar(20) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists saved_addresses_user_id_idx on public.saved_addresses(user_id);

create table if not exists public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(user_id, product_id)
);

create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text not null,
  created_at timestamptz not null default now(),
  unique(user_id, product_id, order_id)
);
create index if not exists product_reviews_product_id_idx on public.product_reviews(product_id);

create table if not exists public.store_settings (
  id smallint primary key check (id = 1),
  free_shipping_threshold numeric(12,2) not null check (free_shipping_threshold >= 0),
  delivery_fee numeric(12,2) not null check (delivery_fee >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name varchar(200) not null,
  email varchar(320) not null,
  subject varchar(300) not null,
  message text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email varchar(320) not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists password_reset_tokens_user_id_idx on public.password_reset_tokens(user_id);

-- Product images already have a supported single-image field (products.image_url).
-- Add a product_images table only if the product gallery needs multiple images.
-- Seed/configure store_settings only after the store owner chooses the values.
