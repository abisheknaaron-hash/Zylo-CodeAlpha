# Database schema
Generated from backend/database (migrations run in file order).
```sql
create table if not exists users(id serial primary key,name text not null,email text unique not null,phone text,password_hash text not null,role text not null default 'customer' check(role in('customer','admin')),created_at timestamptz default now(),updated_at timestamptz default now());
create table if not exists categories(id serial primary key,name text unique not null,created_at timestamptz default now(),updated_at timestamptz default now());
create table if not exists products(id serial primary key,category_id int not null references categories,name text not null,slug text unique not null,brand text not null,description text,price int not null check(price>0),original_price int not null,stock int not null check(stock>=0),rating numeric(2,1) default 0,review_count int default 0,featured boolean default false,created_at timestamptz default now(),updated_at timestamptz default now());
create index if not exists products_cat on products(category_id);
create table if not exists product_images(id serial primary key,product_id int not null references products on delete cascade,url text not null,created_at timestamptz default now());
create table if not exists carts(id serial primary key,user_id int unique not null references users,created_at timestamptz default now(),updated_at timestamptz default now());
create table if not exists cart_items(id serial primary key,cart_id int not null references carts on delete cascade,product_id int not null references products on delete cascade,quantity int not null check(quantity>0),unique(cart_id,product_id));
create table if not exists wishlists(id serial primary key,user_id int unique not null references users);
create table if not exists wishlist_items(wishlist_id int references wishlists on delete cascade,product_id int references products on delete cascade,primary key(wishlist_id,product_id));
create table if not exists addresses(id serial primary key,user_id int not null references users,full_name text,email text,phone text,address text,city text,state text,pin text,created_at timestamptz default now());
create table if not exists orders(id serial primary key,order_number text unique not null,user_id int not null references users,address_id int not null references addresses,request_key text not null,status text not null default 'Pending',payment_method text not null default 'COD',subtotal int not null,discount int not null,shipping int not null,total int not null,created_at timestamptz default now(),updated_at timestamptz default now(),unique(user_id,request_key));
create table if not exists order_items(id serial primary key,order_id int not null references orders on delete cascade,product_id int references products on delete set null,name text not null,price int not null,quantity int not null);
create table if not exists order_status_history(id serial primary key,order_id int not null references orders on delete cascade,status text not null,created_at timestamptz default now());
create table if not exists reviews(id serial primary key,product_id int references products on delete cascade,user_id int references users,rating int check(rating between 1 and 5),comment text,created_at timestamptz default now(),unique(product_id,user_id));
create table if not exists newsletter_subscribers(id serial primary key,email text unique not null,created_at timestamptz default now());
alter table products add column if not exists specifications text;
update products set specifications='Brand: '||brand||'. Sample specification; edit before launch.' where specifications is null;
create index if not exists reviews_product on reviews(product_id);
alter table addresses add column if not exists saved boolean not null default false;
create table if not exists contact_messages(id serial primary key,name text not null,email text not null,subject text not null,message text not null,created_at timestamptz default now());
alter table users enable row level security;
alter table categories enable row level security;
alter table products enable row level security;
alter table product_images enable row level security;
alter table carts enable row level security;
alter table cart_items enable row level security;
alter table wishlists enable row level security;
alter table wishlist_items enable row level security;
alter table addresses enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table order_status_history enable row level security;
alter table reviews enable row level security;
alter table newsletter_subscribers enable row level security;
alter table contact_messages enable row level security;
```
