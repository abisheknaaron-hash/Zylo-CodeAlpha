create table users(
  id uuid primary key default gen_random_uuid(),
  name varchar not null,
  email varchar not null unique,
  password_hash text not null,
  phone varchar,
  role varchar not null default 'customer' check(role in ('customer','admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table categories(
  id uuid primary key default gen_random_uuid(),
  name varchar not null,
  slug varchar not null unique,
  description text,
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table products(
  id uuid primary key default gen_random_uuid(),
  category_id uuid references categories(id) on delete restrict,
  name varchar not null,
  slug varchar not null unique,
  description text,
  price numeric not null check(price>=0),
  image_url text,
  stock integer not null default 0 check(stock>=0),
  is_active boolean not null default true,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table cart_items(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  product_id uuid not null references products(id) on delete restrict,
  quantity integer not null check(quantity>0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id,product_id)
);
create table inventory_adjustments(
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  quantity_change integer not null,
  reason text not null,
  actor_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table orders(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete restrict,
  order_number varchar not null unique,
  status varchar not null default 'PLACED' check(status in ('PLACED','CONFIRMED','PROCESSING','SHIPPED','DELIVERED','CANCELLED')),
  payment_method varchar not null default 'COD' check(payment_method='COD'),
  payment_status varchar not null default 'PENDING' check(payment_status in ('PENDING','COLLECTED','FAILED')),
  subtotal numeric not null check(subtotal>=0),
  delivery_fee numeric not null default 0 check(delivery_fee>=0),
  total_amount numeric not null check(total_amount>=0),
  recipient_name varchar not null,
  phone varchar not null,
  address_line1 varchar not null,
  address_line2 varchar,
  city varchar not null,
  state varchar not null,
  postal_code varchar not null,
  delivery_notes text,
  idempotency_key varchar,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id,idempotency_key)
);
create table order_items(
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  product_name varchar not null,
  unit_price numeric not null check(unit_price>=0),
  quantity integer not null check(quantity>0),
  line_total numeric not null check(line_total>=0),
  created_at timestamptz not null default now()
);
create table order_status_history(
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  old_status varchar,
  new_status varchar not null,
  changed_by uuid references users(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create table _zylo_migrations(name varchar primary key,applied_at timestamptz not null default now());
