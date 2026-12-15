alter table products add column if not exists specifications text;
update products set specifications='Brand: '||brand||'. Sample specification; edit before launch.' where specifications is null;
create index if not exists reviews_product on reviews(product_id);
