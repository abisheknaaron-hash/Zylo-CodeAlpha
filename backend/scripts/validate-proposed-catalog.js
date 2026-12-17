const fs = require('node:fs');
const path = require('node:path');

const catalogDir = path.join(__dirname, '..', 'catalog');
const imageDir = path.join(__dirname, '..', '..', 'frontend', 'img');
const categoryIds = new Set([
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const productFields = ['category_id', 'description', 'image_url', 'is_active', 'is_featured', 'name', 'price', 'stock'];

function readCatalog() {
  return {
    products: JSON.parse(fs.readFileSync(path.join(catalogDir, 'proposed-products.json'), 'utf8')),
    baseline: JSON.parse(fs.readFileSync(path.join(catalogDir, 'production-baseline.json'), 'utf8'))
  };
}

function validateCatalog(products, baseline) {
  const errors = [];
  if (!Array.isArray(products) || products.length !== 26) errors.push('Expected exactly 26 proposed products.');
  if (!baseline || baseline.expectedProductCount !== 4 || !Array.isArray(baseline.products) || baseline.products.length !== 4) {
    errors.push('Production baseline must contain exactly the four verified existing products.');
  }
  if (!Array.isArray(products)) return errors;

  const names = new Set((baseline?.products || []).map(product => String(product.name).trim().toLowerCase()));
  const descriptions = new Set();
  for (const [index, product] of products.entries()) {
    const label = `Product ${index + 1}`;
    if (!product || typeof product !== 'object' || Array.isArray(product)) {
      errors.push(`${label} must be an object.`);
      continue;
    }
    if (JSON.stringify(Object.keys(product).sort()) !== JSON.stringify(productFields)) {
      errors.push(`${label} fields do not match the prepared production API payload.`);
    }
    if (typeof product.name !== 'string' || !product.name.trim() || product.name.length > 200) errors.push(`${label} has an invalid name.`);
    const name = String(product.name || '').trim().toLowerCase();
    if (names.has(name)) errors.push(`${label} duplicates a proposed or existing product name.`);
    names.add(name);
    if (typeof product.description !== 'string' || !product.description.trim() || product.description.length > 10000) errors.push(`${label} has an invalid description.`);
    const description = String(product.description || '').trim().toLowerCase();
    if (descriptions.has(description)) errors.push(`${label} duplicates a proposed description.`);
    descriptions.add(description);
    if (!uuid.test(String(product.category_id || '')) || !categoryIds.has(product.category_id)) errors.push(`${label} has an unverified category UUID.`);
    if (!Number.isFinite(Number(product.price)) || Number(product.price) <= 0 || Number(product.price) > 1e9) errors.push(`${label} has an invalid price.`);
    if (!Number.isInteger(product.stock) || product.stock < 0 || product.stock > 1e7) errors.push(`${label} has invalid stock.`);
    if (product.is_active !== true) errors.push(`${label} must be active.`);
    if (typeof product.is_featured !== 'boolean') errors.push(`${label} must specify featured status.`);

    if (typeof product.image_url !== 'string') {
      errors.push(`${label} has no image URL.`);
    } else if (product.image_url.startsWith('/img/')) {
      const imagePath = path.resolve(imageDir, product.image_url.slice('/img/'.length));
      if (!imagePath.startsWith(imageDir + path.sep) || !fs.existsSync(imagePath) || !fs.statSync(imagePath).isFile()) {
        errors.push(`${label} references a missing local product photo.`);
      }
    } else {
      try {
        const image = new URL(product.image_url);
        if (image.protocol !== 'https:' || image.hostname !== 'images.unsplash.com' || image.username || image.password || image.hash) {
          errors.push(`${label} image URL must use the approved HTTPS Unsplash image host.`);
        }
      } catch {
        errors.push(`${label} has an invalid image URL.`);
      }
    }
  }
  return errors;
}

if (require.main === module) {
  const { products, baseline } = readCatalog();
  const errors = validateCatalog(products, baseline);
  if (errors.length) {
    console.error(`Catalog validation failed (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    const counts = products.reduce((result, product) => {
      result[product.category_id] = (result[product.category_id] || 0) + 1;
      return result;
    }, {});
    console.log(`Catalog validation passed: ${products.length} products; ${baseline.products.length} existing products are protected.`);
    for (const category of baseline.categories) console.log(`${category.name}: ${counts[category.id] || 0} proposed products.`);
  }
}

module.exports = { readCatalog, validateCatalog };
