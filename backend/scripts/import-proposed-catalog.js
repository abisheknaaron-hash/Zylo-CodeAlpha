require('../config/env');
const { readCatalog, validateCatalog } = require('./validate-proposed-catalog');

const API = 'https://zylo-m9nq.onrender.com/api';
const CONFIRMATION = 'YES-INSERT-26-ZYLO-PRODUCTS';

function normaliseProduct(product) {
  return {
    id: String(product.id),
    name: product.name,
    category_id: product.category_id,
    slug: product.slug,
    description: product.description ?? null,
    price: Number(product.price).toFixed(2),
    stock: Number(product.stock),
    image_url: product.image_url ?? product.image ?? null,
    is_featured: Boolean(product.is_featured ?? product.featured),
    is_active: Boolean(product.is_active)
  };
}

function verifyExistingProducts(currentProducts, baseline) {
  if (!Array.isArray(currentProducts) || currentProducts.length !== baseline.expectedProductCount) {
    throw Error(`Expected exactly ${baseline.expectedProductCount} current products; found ${Array.isArray(currentProducts) ? currentProducts.length : 'an invalid response'}. No product was inserted.`);
  }
  const expected = new Map(baseline.products.map(product => [product.id, product]));
  const current = new Map(currentProducts.map(product => [product.id, normaliseProduct(product)]));
  if (current.size !== expected.size) throw Error('The current product list contains duplicate IDs. No product was inserted.');
  for (const [id, product] of expected) {
    if (JSON.stringify(current.get(id)) !== JSON.stringify(normaliseProduct(product))) {
      throw Error(`The verified baseline product ${id} changed. No product was inserted.`);
    }
  }
}

async function request(path, token, method = 'GET', body) {
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw Error(`API request failed for ${method} ${path}.`);
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) {
    throw Error(`${method} ${path} returned HTTP ${response.status}${result.message ? `: ${result.message}` : '.'}`);
  }
  return result.data;
}

async function obtainAdminToken(env) {
  if (typeof env.ZYLO_ADMIN_TOKEN === 'string' && env.ZYLO_ADMIN_TOKEN.trim()) return env.ZYLO_ADMIN_TOKEN;
  if (typeof env.ADMIN_EMAIL !== 'string' || !env.ADMIN_EMAIL.trim() ||
      typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) {
    throw Error('No action taken: provide an authorized ZYLO_ADMIN_TOKEN or configure ADMIN_EMAIL and ADMIN_PASSWORD for existing admin login. Values are never printed.');
  }

  let response;
  try {
    response = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }),
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw Error('Admin login request failed. No catalogue request was made.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success || typeof result.data?.token !== 'string') {
    throw Error(`Admin login failed (HTTP ${response.status}). No catalogue request was made.`);
  }
  if (result.data.user?.role !== 'admin') {
    throw Error('Login did not return an admin session. No catalogue request was made.');
  }
  return result.data.token;
}

async function preflight(products, baseline, token) {
  const [currentProducts, categories] = await Promise.all([
    request('/admin/products', token),
    request('/categories', token)
  ]);
  verifyExistingProducts(currentProducts, baseline);

  const currentCategories = new Map(categories.map(category => [category.id, category]));
  for (const expected of baseline.categories) {
    const actual = currentCategories.get(expected.id);
    if (!actual || actual.name !== expected.name || actual.is_active !== true) {
      throw Error(`Verified category ${expected.name} is missing or inactive. No product was inserted.`);
    }
  }
  const names = new Set(currentProducts.map(product => product.name.trim().toLowerCase()));
  for (const product of products) {
    if (names.has(product.name.trim().toLowerCase())) throw Error(`Product name already exists: ${product.name}. No product was inserted.`);
    names.add(product.name.trim().toLowerCase());
  }
  return { currentProducts, categories };
}

async function run(args = process.argv.slice(2), env = process.env) {
  const { products, baseline } = readCatalog();
  const errors = validateCatalog(products, baseline);
  if (errors.length) throw Error(`Catalog validation failed: ${errors.join(' ')}`);

  const preflightOnly = args.length === 1 && args[0] === '--preflight-only';
  const confirmed = args.length === 1 && args[0] === '--confirm-production-insert';
  if (!preflightOnly && !confirmed) {
    throw Error('No action taken. Use --preflight-only for read-only checks or --confirm-production-insert with the explicit environment confirmation to insert.');
  }
  if (confirmed && env.ZYLO_CONFIRM_PRODUCTION_CATALOG_INSERT !== CONFIRMATION) {
    throw Error('No action taken: production confirmation environment setting is missing or incorrect.');
  }
  const token = await obtainAdminToken(env);

  const { currentProducts, categories } = await preflight(products, baseline, token);
  if (preflightOnly) {
    const report = {
      preflight: 'passed',
      productionProductRows: currentProducts.length,
      activeProductCount: currentProducts.filter(product => product.is_active === true).length,
      existingProductNames: currentProducts.map(product => product.name),
      categories: categories.map(category => ({ id: category.id, name: category.name, is_active: category.is_active })),
      proposedCount: products.length,
      proposedNamesUniqueAgainstProduction: true,
      proposalValidation: 'passed',
      baselineMatches: true,
      expectedTotalAfterApproval: currentProducts.length + products.length,
      productWritesPerformed: 0
    };
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  try {
    const created = await request('/admin/products/batch', token, 'POST', {
      expected_product_count: baseline.expectedProductCount,
      expected_baseline: baseline.products,
      products
    });
    if (!Array.isArray(created) || created.length !== products.length || created.some((item,index) =>
      !item?.id || item.is_active !== true || item.category_id !== products[index].category_id || item.image !== products[index].image_url
    )) throw Error('The API response did not match the requested active product batch.');
  } catch (error) {
    throw Error(`Atomic catalogue import failed: ${error.message} Read the admin product list before any retry.`);
  }

  const finalProducts = await request('/admin/products', token);
  verifyExistingProducts(finalProducts.filter(product => baseline.products.some(old => old.id === product.id)), baseline);
  const finalNames = new Set(finalProducts.map(product => product.name.trim().toLowerCase()));
  const activeProducts = finalProducts.filter(product => product.is_active === true);
  const categoryCounts = new Map(baseline.categories.map(category => [category.id, activeProducts.filter(product => product.category_id === category.id).length]));
  if (finalProducts.length !== 30 || activeProducts.length !== 30 || products.some(product => !finalNames.has(product.name.trim().toLowerCase())) ||
      baseline.categories.some(category => categoryCounts.get(category.id) !== 10)) {
    throw Error('Batch insert returned but final verification did not find 30 active products with 10 in each category. Inspect the admin product list before taking further action.');
  }
  console.log('Final catalogue verification passed: all four baseline products preserved; all 26 proposed products present and active; 10 products in each category (30 total).');
}

if (require.main === module) {
  run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { normaliseProduct, obtainAdminToken, run, validateCatalog, verifyExistingProducts };
