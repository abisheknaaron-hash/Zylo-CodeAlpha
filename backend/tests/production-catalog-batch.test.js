const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const jwt = require('jsonwebtoken');
const { PGlite } = require('@electric-sql/pglite');
const { readCatalog } = require('../scripts/validate-proposed-catalog');
const registerProductionRoutes = require('../production-storefront');

const secret = 'isolated-catalog-batch-test-secret-0123456789';
const adminId = 'a3000000-0000-4000-8000-000000000001';
const customerId = 'a3000000-0000-4000-8000-000000000002';
const { baseline } = readCatalog();
const categoryId = baseline.categories[0].id;

const product = (name, overrides = {}) => ({
  name,
  category_id: categoryId,
  description: `${name} description`,
  price: 1250,
  stock: 8,
  image_url: '/img/catalog-test.webp',
  is_featured: false,
  is_active: true,
  ...overrides
});

async function setup(t, { failName } = {}) {
  const database = new PGlite();
  await database.exec(fs.readFileSync(path.join(__dirname, 'fixtures/production-schema.sql'), 'utf8'));
  await database.query(`insert into users(id,name,email,password_hash,role) values
    ($1,'Batch Admin','batch-admin@test.invalid','unused','admin'),
    ($2,'Batch Customer','batch-customer@test.invalid','unused','customer')`, [adminId, customerId]);
  for (const category of baseline.categories) {
    await database.query('insert into categories(id,name,slug) values($1,$2,$3)', [category.id, category.name, category.id]);
  }
  for (const item of baseline.products) {
    await database.query(`insert into products(id,category_id,name,slug,description,price,image_url,stock,is_active,is_featured)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [item.id,item.category_id,item.name,item.slug,item.description,item.price,item.image_url,item.stock,item.is_active,item.is_featured]);
  }
  if (failName) {
    await database.exec(`create function reject_named_catalog_item() returns trigger language plpgsql as $$
      begin if new.name = '${failName}' then raise exception 'simulated insert failure'; end if; return new; end $$;
      create trigger reject_named_catalog_item before insert on products for each row execute function reject_named_catalog_item();`);
  }
  const db = {
    query: async (sql, params) => (await database.query(sql, params)).rows,
    tx: fn => database.transaction(tx => fn(async (sql, params) => (await tx.query(sql, params)).rows))
  };
  const app = express();
  app.use(express.json({ limit: '20kb' }));
  const fail = (status, message) => { throw Object.assign(Error(message), { status }); };
  const h = fn => (req, res, next) => Promise.resolve().then(() => fn(req, res)).then(data => res.json({ success: true, data })).catch(next);
  const auth = role => (req, res, next) => {
    try { req.user = jwt.verify((req.headers.authorization || '').slice(7), secret); }
    catch { return res.status(401).json({ success: false, message: 'Please log in' }); }
    if (role && req.user.role !== role) return res.status(403).json({ success: false, message: 'Not allowed' });
    next();
  };
  const uuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''))
    ? String(value) : fail(400, 'Invalid id');
  const str = (value, label) => typeof value === 'string' && value.trim() && value.length <= 200
    ? value.trim() : fail(400, `Enter a valid ${label}`);
  registerProductionRoutes(app, { h, fail, auth, id: uuid, db, str });
  app.use((error, req, res, next) => res.status(error.status || 500).json({ success: false, message: error.status ? error.message : 'Something went wrong' }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await database.close(); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const adminToken = jwt.sign({ id: adminId, role: 'admin' }, secret, { expiresIn: '1h' });
  const customerToken = jwt.sign({ id: customerId, role: 'customer' }, secret, { expiresIn: '1h' });
  const call = async (body, token) => {
    const response = await fetch(`${base}/admin/products/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ expected_product_count: baseline.expectedProductCount, expected_baseline: baseline.products, ...body })
    });
    return { status: response.status, ...await response.json() };
  };
  return { call, db, adminToken, customerToken };
}

test('admin batch endpoint inserts products in one transaction', async t => {
  const { call, db, adminToken } = await setup(t);
  const response = await call({ products: [product('Batch Item One'), product('Batch Item Two')] }, adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.data.length, 2);
  assert.ok(response.data.every(item => item.id && item.is_active === true));
  assert.equal((await db.query('select count(*)::int count from products where is_active=true'))[0].count, 6);
  assert.equal((await db.query('select count(*)::int count from orders'))[0].count, 0);
  assert.equal((await db.query('select count(*)::int count from users'))[0].count, 2);
});

test('batch endpoint rejects duplicate names already in production or within the batch', async t => {
  const { call, db, adminToken } = await setup(t);
  assert.equal((await call({ products: [product(' wireless headphones ')] }, adminToken)).status, 409);
  assert.equal((await call({ products: [product('Twin Item'), product('twin item')] }, adminToken)).status, 409);
  assert.equal((await db.query('select count(*)::int count from products'))[0].count, 4);
});

test('batch endpoint rejects invalid records before inserting', async t => {
  const { call, db, adminToken } = await setup(t);
  assert.equal((await call({ products: [product('Valid First'), product('Invalid Second', { price: -1 })] }, adminToken)).status, 400);
  assert.equal((await call({ products: [product('Invalid Price', { price: -1 })] }, adminToken)).status, 400);
  assert.equal((await call({ products: [product('Extra Field', { id: 'not-accepted' })] }, adminToken)).status, 400);
  assert.equal((await call({ products: new Array(27).fill(null).map((_, index) => product(`Oversized ${index}`)) }, adminToken)).status, 400);
  assert.equal((await db.query('select count(*)::int count from products'))[0].count, 4);
});

test('batch endpoint rejects a changed protected baseline without inserting', async t => {
  const { call, db, adminToken } = await setup(t);
  await db.query('update products set stock=stock+1 where id=$1', [baseline.products[0].id]);
  assert.equal((await call({ products: [product('Baseline Drift Attempt')] }, adminToken)).status, 409);
  assert.equal((await db.query('select count(*)::int count from products'))[0].count, 4);
});

test('batch endpoint rejects inactive categories without inserting', async t => {
  const { call, db, adminToken } = await setup(t);
  await db.query('update categories set is_active=false where id=$1', [categoryId]);
  assert.equal((await call({ products: [product('Inactive Category Attempt')] }, adminToken)).status, 400);
  assert.equal((await db.query('select count(*)::int count from products'))[0].count, 4);
});

test('batch endpoint requires admin authorization', async t => {
  const { call, db, customerToken } = await setup(t);
  assert.equal((await call({ products: [product('Unauthenticated')] })).status, 401);
  assert.equal((await call({ products: [product('Customer Attempt')] }, customerToken)).status, 403);
  assert.equal((await db.query('select count(*)::int count from products'))[0].count, 4);
});

test('an insertion failure rolls the entire batch back', async t => {
  const { call, db, adminToken } = await setup(t, { failName: 'Trigger Failure Item' });
  const response = await call({ products: [product('Earlier Batch Item'), product('Trigger Failure Item')] }, adminToken);
  assert.equal(response.status, 500);
  assert.equal(response.message, 'Something went wrong');
  assert.equal((await db.query('select count(*)::int count from products'))[0].count, 4);
  assert.equal((await db.query('select count(*)::int count from users'))[0].count, 2);
  assert.equal((await db.query('select count(*)::int count from orders'))[0].count, 0);
});
