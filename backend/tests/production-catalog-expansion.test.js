const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const jwt = require('jsonwebtoken');
const { PGlite } = require('@electric-sql/pglite');
const { readCatalog, validateCatalog } = require('../scripts/validate-proposed-catalog');
const { obtainAdminToken, run: importProposedCatalog, verifyExistingProducts } = require('../scripts/import-proposed-catalog');
const registerProductionRoutes = require('../production-storefront');

const secret = 'isolated-catalog-expansion-test-secret-0123456789';
const adminId = 'a2000000-0000-4000-8000-000000000001';
const customerId = 'a2000000-0000-4000-8000-000000000002';

test('catalog proposal matches the production payload and preserves the four-product baseline', async () => {
  const { products, baseline } = readCatalog();
  assert.deepEqual(validateCatalog(products, baseline), []);
  assert.equal(products.length, 26);
  assert.equal(baseline.products.length, 4);
  assert.equal(new Set(products.map(product => product.name.toLowerCase())).size, 26);
  assert.ok(products.every(product => product.is_active === true));
  assert.ok(products.every(product => !Object.hasOwn(product, 'original_price')));
  assert.doesNotThrow(() => verifyExistingProducts(baseline.products, baseline));
  assert.throws(() => verifyExistingProducts(baseline.products.slice(1), baseline), /Expected exactly 4/);
  await assert.rejects(obtainAdminToken({}), /No action taken/);
  const changed = baseline.products.map(product => ({ ...product }));
  changed[0].stock += 1;
  assert.throws(() => verifyExistingProducts(changed, baseline), /changed/);
});

test('26 proposed UUID products pass the production API without changing the four existing products', async t => {
  const { products, baseline } = readCatalog();
  const database = new PGlite();
  await database.exec(fs.readFileSync(path.join(__dirname, 'fixtures/production-schema.sql'), 'utf8'));
  await database.query(`insert into users(id,name,email,password_hash,role) values
    ($1,'Local Admin','admin@catalog-test.invalid','unused','admin'),
    ($2,'Local Customer','customer@catalog-test.invalid','unused','customer')`, [adminId, customerId]);
  for (const category of baseline.categories) {
    await database.query('insert into categories(id,name,slug) values($1,$2,$3)', [category.id, category.name, category.id]);
  }
  for (const product of baseline.products) {
    await database.query(`insert into products
      (id,category_id,name,slug,description,price,image_url,stock,is_active,is_featured)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [
      product.id, product.category_id, product.name, product.slug, product.description,
      product.price, product.image_url, product.stock, product.is_active, product.is_featured
    ]);
  }

  const db = {
    query: async (sql, params) => (await database.query(sql, params)).rows,
    tx: fn => database.transaction(tx => fn(async (sql, params) => (await tx.query(sql, params)).rows))
  };
  const app = express();
  app.use(express.json());
  const fail = (status, message) => { throw Object.assign(Error(message), { status }); };
  const h = fn => (req, res, next) => Promise.resolve().then(() => fn(req, res)).then(data => res.json({ success: true, data })).catch(next);
  const id = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''))
    ? String(value) : fail(400, 'Invalid id');
  const str = (value, label) => typeof value === 'string' && value.trim() && value.length <= 200
    ? value.trim() : fail(400, `Enter a valid ${label}`);
  const auth = role => (req, res, next) => {
    try { req.user = jwt.verify((req.headers.authorization || '').slice(7), secret); }
    catch { return res.status(401).json({ success: false, message: 'Please log in' }); }
    if (role && req.user.role !== role) return res.status(403).json({ success: false, message: 'Not allowed' });
    next();
  };
  registerProductionRoutes(app, { h, fail, auth, id, db, str });
  app.use((error, req, res, next) => res.status(error.status || 500).json({ success: false, message: error.message }));
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await database.close(); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const adminToken = jwt.sign({ id: adminId, role: 'admin' }, secret, { expiresIn: '1h' });
  const customerToken = jwt.sign({ id: customerId, role: 'customer' }, secret, { expiresIn: '1h' });
  const call = async (url, method = 'GET', body, token) => {
    const response = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, ...await response.json() };
  };

  const beforeRows = await db.query(`select id,category_id,name,slug,description,price,image_url,stock,is_active,is_featured
    from products order by id`);
  assert.equal(beforeRows.length, 4);
  assert.equal((await db.query('select count(*)::int count from orders'))[0].count, 0);

  await assert.rejects(importProposedCatalog([], {
    ZYLO_ADMIN_TOKEN: adminToken,
    ZYLO_CONFIRM_PRODUCTION_CATALOG_INSERT: 'wrong-confirmation'
  }), /No action taken/);
  const nativeFetch = global.fetch;
  const originalLog = console.log;
  const methods = [];
  const paths = [];
  const importLogs = [];
  global.fetch = (url, options = {}) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://zylo-m9nq.onrender.com');
    methods.push(options.method || 'GET');
    paths.push(parsed.pathname);
    if (parsed.pathname === '/api/auth/login') {
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), { email: 'admin@local-test.invalid', password: 'local-test-password' });
      return Promise.resolve(new Response(JSON.stringify({ success: true, data: { token: adminToken, user: { role: 'admin' } } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      }));
    }
    return nativeFetch(`${base}${parsed.pathname.replace(/^\/api/, '')}${parsed.search}`, options);
  };
  console.log = (...parts) => importLogs.push(parts.join(' '));
  try {
    await importProposedCatalog(['--preflight-only'], {
      ADMIN_EMAIL: 'admin@local-test.invalid',
      ADMIN_PASSWORD: 'local-test-password'
    });
    assert.ok(methods.length >= 3 && methods[0] === 'POST' && methods.slice(1).every(method => method === 'GET'));
    assert.equal((await db.query('select count(*)::int count from products'))[0].count, 4);
    const preflightReport = JSON.parse(importLogs.find(line => line.startsWith('{')));
    assert.equal(preflightReport.activeProductCount, 4);
    assert.equal(preflightReport.proposedNamesUniqueAgainstProduction, true);
    assert.equal(preflightReport.baselineMatches, true);
    assert.equal(preflightReport.productWritesPerformed, 0);
    methods.length = 0;
    await importProposedCatalog(['--confirm-production-insert'], {
      ZYLO_ADMIN_TOKEN: adminToken,
      ZYLO_CONFIRM_PRODUCTION_CATALOG_INSERT: 'YES-INSERT-26-ZYLO-PRODUCTS'
    });
  } finally {
    global.fetch = nativeFetch;
    console.log = originalLog;
  }
  assert.equal(methods.filter(method => method === 'POST').length, 1);
  assert.equal(paths.filter(path => path === '/api/admin/products/batch').length, 1);
  assert.equal(paths.filter(path => path === '/api/products').length, 0);
  assert.ok(methods.every(method => ['GET', 'POST'].includes(method)));
  assert.match(importLogs.at(-1), /all 26 proposed products present and active; 10 products in each category \(30 total\)/);

  const [count] = await db.query('select count(*)::int count from products where is_active=true');
  assert.equal(count.count, 30);
  const afterRows = await db.query(`select id,category_id,name,slug,description,price,image_url,stock,is_active,is_featured
    from products where id in ($1,$2,$3,$4) order by id`, baseline.products.map(product => product.id));
  assert.deepEqual(afterRows, beforeRows);
  assert.equal((await db.query('select count(*)::int count from orders'))[0].count, 0);

  for (const category of baseline.categories) {
    const filtered = await call(`/products?category=${category.id}`);
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.length, 10);
    assert.ok(filtered.data.every(product => product.category_id === category.id));
  }
  const search = await call('/products?search=linen');
  assert.equal(search.status, 200);
  assert.equal(search.data.length, 1);
  assert.equal(search.data[0].name, 'Linen Button Shirt');

  const low = await call('/products?sort=low');
  const high = await call('/products?sort=high');
  assert.equal(low.status, 200);
  assert.equal(high.status, 200);
  assert.equal(Number(low.data[0].price), Math.min(...products.map(product => product.price), ...baseline.products.map(product => Number(product.price))));
  assert.equal(Number(high.data[0].price), Math.max(...products.map(product => product.price), ...baseline.products.map(product => Number(product.price))));

  const pages = await Promise.all([1, 2, 3].map(page => call(`/products?page=${page}`)));
  assert.deepEqual(pages.map(page => page.data.length), [12, 12, 6]);
  assert.equal(new Set(pages.flatMap(page => page.data.map(product => product.id))).size, 30);

  const sample = products[0];
  const created = (await call('/admin/products', 'GET', undefined, adminToken)).data.find(product => product.name === sample.name);
  assert.ok(created);
  const detail = await call(`/products/${created.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.image, sample.image_url);
  assert.equal(detail.data.category_id, sample.category_id);
  const cartAdd = await call('/cart', 'POST', { productId: created.id, quantity: 2 }, customerToken);
  assert.equal(cartAdd.status, 200);
  assert.equal(cartAdd.data[0].quantity, 2);
  assert.equal(cartAdd.data[0].image, sample.image_url);
  assert.equal((await call('/cart', 'GET', undefined, customerToken)).data.length, 1);

  const adminProducts = await call('/admin/products', 'GET', undefined, adminToken);
  assert.equal(adminProducts.status, 200);
  assert.equal(adminProducts.data.length, 30);
  assert.equal((await call('/admin/products')).status, 401);
});
