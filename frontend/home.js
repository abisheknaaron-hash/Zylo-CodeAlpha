const categoryArtwork = name => {
  const value = String(name || '').toLowerCase();
  if (value.includes('electronic')) return '/img/wireless-earbuds.webp';
  if (value.includes('fashion')) return '/img/linen-shirt.webp';
  if (value.includes('accessor')) return '/img/leather-wallet.webp';
  if (value.includes('home')) return '/img/desk-lamp.webp';
  if (value.includes('sport')) return '/img/yoga-mat.webp';
  if (value.includes('lifestyle')) return '/img/scented-candle.webp';
  return '/img/zylo-fallback.svg';
};

let storeCapabilities = null;

const pic = p => `<img class="pic" src="${esc(p.image || p.images?.[0]?.url || '/img/zylo-fallback.svg')}" alt="${esc(p.name)}" loading="lazy">`;

const card = p => {
  const discount = p.original_price > p.price ? Math.round((p.original_price - p.price) * 100 / p.original_price) : 0;
  const rating = Number(p.rating) > 0 && Number(p.review_count) > 0
    ? `<p class="rating-line" aria-label="Rated ${esc(p.rating)} out of 5">★ ${esc(p.rating)} <span>(${esc(p.review_count)} reviews)</span></p>`
    : '';
  return `<article class="card">
    <div class="product-card-art">
      <a class="product-image-link" href="#/product/${encodeURIComponent(p.id)}" aria-label="View ${esc(p.name)}">
        ${pic(p)}
      </a>
      ${p.featured ? '<span class="product-badge">Featured</span>' : ''}
      ${discount ? `<span class="product-badge ${p.featured ? 'second-badge' : ''}">${discount}% off</span>` : ''}
      ${storeCapabilities?.wishlist === false ? '' : `<button class="button icon-button wishlist-card-button" type="button" data-wish="${esc(p.id)}" aria-label="Save ${esc(p.name)} to wishlist">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.7c0 5.2-8.8 10.1-8.8 10.1S3.2 13.9 3.2 8.7A4.2 4.2 0 0 1 11 6.4l1 1 1-1a4.2 4.2 0 0 1 7.8 2.3Z"></path></svg>
      </button>`}
    </div>
    <div class="product-card-body">
      <span class="product-brand">${esc(p.brand || p.category || 'ZYLO selection')}</span>
      <h3><a href="#/product/${encodeURIComponent(p.id)}">${esc(p.name)}</a></h3>
      <p class="price-line"><strong>₹${esc(p.price)}</strong>${discount ? `<s>₹${esc(p.original_price)}</s><span class="discount">${discount}% off</span>` : ''}</p>
      ${rating}
      <p class="stock-line ${p.stock ? 'available' : ''}">${p.stock ? `${esc(p.stock)} available` : 'Currently out of stock'}</p>
      <button class="button" type="button" data-add="${esc(p.id)}" ${p.stock ? '' : 'disabled'}>${p.stock ? 'Add to bag' : 'Unavailable'}</button>
    </div>
  </article>`;
};

const shelf = (title, items, href, eyebrow, unavailable = false) => `<section class="home-section">
  <div class="section-heading">
    <div><span class="eyebrow">${eyebrow}</span><h2>${title}</h2></div>
    <a class="text-link" href="${href}">Explore all <span aria-hidden="true">→</span></a>
  </div>
  <div class="grid">${items.slice(0, 4).map(card).join('') || `<p class="shelf-empty">${unavailable ? 'Product data could not be loaded from the store right now.' : 'There are no products in this collection yet.'}</p>`}</div>
</section>`;

pages[''] = async () => {
  const results = await Promise.allSettled([
    cats ? Promise.resolve(cats) : api('/categories'),
    api('/products?sort='),
    api('/products?sort=new'),
    api('/products?sort=best'),
    api('/capabilities')
  ]);
  const categoryUnavailable = results[0].status === 'rejected';
  const productsUnavailable = results.slice(1, 4).some(result => result.status === 'rejected');
  if (results[0].status === 'fulfilled') cats = results[0].value;
  if (results[4].status === 'fulfilled') storeCapabilities = results[4].value;
  const unavailable = categoryUnavailable || productsUnavailable;
  const failure = results.find(result => result.status === 'rejected');
  const values = results.map(result => result.status === 'fulfilled' ? result.value : []);
  const [categories, featured, fresh, best] = values;
  const promo = featured
    .filter(p => Number(p.original_price) > Number(p.price))
    .sort((a, b) => ((b.original_price - b.price) / b.original_price) - ((a.original_price - a.price) / a.original_price))[0];
  const featuredImage = featured.find(p => p.image)?.image;
  const heroMain = featuredImage || '/img/wireless-earbuds.webp';
  const heroSide = fresh.find(p => p.image && p.image !== heroMain)?.image || '/img/desk-lamp.webp';
  return `${unavailable ? `<div class="service-notice" role="status"><strong>Live catalogue data is temporarily unavailable.</strong> ${esc(failure.reason?.message||'Please retry in a moment.')} Product details and prices are not being replaced with sample data. <button class="button secondary" type="button" data-retry>Retry</button></div>` : ''}<section class="hero">
    <div class="hero-copy">
      <span class="eyebrow">The ZYLO edit · ${categoryUnavailable ? 'collections unavailable' : `${categories.length} collections`}</span>
      <h1>Good things,<br>well chosen.</h1>
      <p>Everyday essentials for the way you live, work and unwind. Explore a considered mix of useful, well-priced finds.</p>
      <div class="hero-actions"><a class="button" href="#/shop">Shop the collection <span aria-hidden="true">→</span></a><a class="button secondary" href="#/shop?sort=new">Explore new arrivals</a></div>
    </div>
    <div class="hero-art" aria-label="A selection of ZYLO products">
      <img class="hero-art-main" src="${esc(heroMain)}" alt="${featuredImage ? 'Featured product from the ZYLO collection' : 'ZYLO collection inspiration'}" fetchpriority="high">
      <img class="hero-art-side" src="${esc(heroSide)}" alt="" loading="eager">
      <span class="hero-art-label">The everyday, elevated.</span>
    </div>
  </section>

  <section class="home-section">
    <div class="section-heading"><div><span class="eyebrow">Shop by interest</span><h2>Find your next favourite</h2></div><p>Browse real collections from our current catalogue.</p></div>
    <div class="category-grid">${categories.map(c => `<button class="category-card" type="button" data-cat="${esc(c.id)}" aria-label="Shop ${esc(c.name)}">
      <img src="${categoryArtwork(c.name)}" alt="" loading="lazy" data-fallback>
      <span class="category-card-copy"><strong>${esc(c.name)}</strong><span>Explore collection →</span></span>
    </button>`).join('') || `<p class="shelf-empty">${categoryUnavailable ? 'Collections could not be loaded from the store right now.' : 'There are no collections available yet.'}</p>`}</div>
  </section>

  ${shelf('A few good finds', featured, '#/shop', 'Featured selection', productsUnavailable)}
  ${shelf('Just arrived', fresh, '#/shop?sort=new', 'New arrivals', productsUnavailable)}
  ${shelf('Loved for everyday', best, '#/shop?sort=best', 'Popular right now', productsUnavailable)}

  ${promo ? `<section class="promotion"><div><span class="eyebrow">A little more for less</span><h2>Good finds, considered prices.</h2><p>Selected products currently have a reduced price. The discount shown on each product is calculated from its listed original price.</p></div><a class="button" href="#/shop?discount=1">Shop marked-down finds <span aria-hidden="true">→</span></a></section>` : ''}

  <section class="home-section">
    <div class="section-heading"><div><span class="eyebrow">The ZYLO difference</span><h2>Shopping, made straightforward</h2></div></div>
    <div class="benefits-grid">
      <article class="benefit"><span class="benefit-number">01</span><h3>Useful by design</h3><p>A multi-category edit focused on practical everyday products.</p></article>
      <article class="benefit"><span class="benefit-number">02</span><h3>Pay on delivery</h3><p>Choose Cash on Delivery at checkout. No online payment is collected here.</p></article>
      <article class="benefit"><span class="benefit-number">03</span><h3>Keep track</h3><p>Signed-in customers can review their orders and follow status updates.</p></article>
    </div>
  </section>

  <section class="newsletter">
    <div><span class="eyebrow">Stay in the know</span><h2>Notes from ZYLO</h2><p>Get occasional product and store updates. No fabricated offers or review claims.</p></div>
    <form data-news><label class="sr-only" for="newsletter-email">Email address</label><input id="newsletter-email" name="email" type="email" autocomplete="email" placeholder="Your email address" required><button class="button" type="submit">Subscribe</button></form>
  </section>`;
};

const originalShop = pages.shop || pages[''];
pages.shop = async () => {
  const [categoriesResult, productsResult, brandsResult, capabilitiesResult] = await Promise.allSettled([
    cats ? Promise.resolve(cats) : api('/categories'),
    api('/products?' + new URLSearchParams(filter)),
    api('/brands'),
    api('/capabilities')
  ]);
  if (categoriesResult.status === 'fulfilled') cats = categoriesResult.value;
  if (capabilitiesResult.status === 'fulfilled') storeCapabilities = capabilitiesResult.value;
  if (productsResult.status === 'rejected') throw productsResult.reason;
  const categories = categoriesResult.status === 'fulfilled' ? categoriesResult.value : [];
  const list = productsResult.value;
  const brands = brandsResult.status === 'fulfilled' ? brandsResult.value : [];
  const opt = (v, l, c) => `<option value="${esc(v)}" ${v == c ? 'selected' : ''}>${l}</option>`;
  const categoryNotice = categoriesResult.status === 'rejected'
    ? `<p class="service-notice" role="status">Category filters are temporarily unavailable. ${esc(categoriesResult.reason?.message || '')}</p>`
    : '';
  const html = `<div class="page-intro"><div class="breadcrumbs"><a href="#/">Home</a> / Shop</div><span class="eyebrow">The full collection</span><h1>Shop all</h1><p>Discover useful, everyday pieces across the current ZYLO catalogue.</p></div>
    <form id="find" class="shop-toolbar">
      <label class="sr-only" for="shop-search">Search products</label><input id="shop-search" name="search" type="search" placeholder="Search products" value="${esc(filter.search || '')}">
      <select name="category" aria-label="Filter by category">${opt('', 'All categories', filter.category)}${categories.map(c => opt(c.id, esc(c.name), filter.category)).join('')}</select>
      <select name="sort" aria-label="Sort products">${[['','Featured'],['low','Price: low to high'],['high','Price: high to low'],['new','Newest'],['best','Best sellers']].map(a => opt(...a, filter.sort)).join('')}</select>
      <button class="button" type="submit">Search</button>
    </form>
    ${categoryNotice}
    <p class="product-count">Page ${esc(filter.page)} · Showing ${list.length} product${list.length === 1 ? '' : 's'} on this page</p>
    <div class="grid">${list.map(card).join('') || '<div class="empty-state"><h2>No products found</h2><p>Try adjusting your search or filters.</p></div>'}</div>
    <div class="pagination"><button class="button secondary" data-page="-1" ${filter.page > 1 ? '' : 'disabled'}>Previous</button><button class="button secondary" data-page="1" ${list.length < 12 ? 'disabled' : ''}>Next</button></div>`;
  const num = (n, label) => `<label class="sr-only" for="filter-${n}">${label}</label><input id="filter-${n}" name="${n}" type="number" min="0" placeholder="${label}" aria-label="${label}" value="${esc(filter[n] || '')}">`;
  const extras = `<div class="advanced-filters">
    ${storeCapabilities?.brandFilter === false ? '' : `<select name="brand" aria-label="Filter by brand"><option value="">All brands</option>${brands.map(b => `<option value="${esc(b.brand)}" ${b.brand === filter.brand ? 'selected' : ''}>${esc(b.brand)}</option>`).join('')}</select>`}
    ${num('min', 'Min price ₹')}${num('max', 'Max price ₹')}
    ${storeCapabilities?.ratings === false ? '' : num('rating', 'Min rating')}
    ${storeCapabilities?.discounts === false ? '' : num('discount', 'Min discount %')}<label><input type="checkbox" name="stock" value="1" ${filter.stock ? 'checked' : ''}> In stock only</label>
  </div>`;
  const brandNotice = storeCapabilities?.brandFilter === false ? '' : brandsResult.status === 'rejected'
    ? `<p class="service-notice" role="status">Brand filters are temporarily unavailable. ${esc(brandsResult.reason?.message || '')}</p>`
    : '';
  return html.replace('<form id="find"', `${brandNotice}<form id="find"`)
    .replace('<button class="button" type="submit">Search</button>', `${extras}<button class="button" type="submit">Apply filters</button>`);
};

pages.categories = async () => {
  const categories = await api('/categories');
  cats = categories;
  return `<div class="page-intro"><div class="breadcrumbs"><a href="#/">Home</a> / Categories</div><span class="eyebrow">Browse the collection</span><h1>Categories</h1><p>Explore the available ZYLO collections.</p></div>
    <div class="category-grid">${categories.map(c => `<a class="category-card" href="#/shop?category=${encodeURIComponent(c.id)}" aria-label="Shop ${esc(c.name)}">
      <img src="${categoryArtwork(c.name)}" alt="" loading="lazy" data-fallback>
      <span class="category-card-copy"><strong>${esc(c.name)}</strong><span>Explore collection →</span></span>
    </a>`).join('') || '<p class="shelf-empty">There are no categories available yet.</p>'}</div>`;
};

view.addEventListener('click', e => {
  const category = e.target.closest('[data-cat]')?.dataset.cat;
  if (category) {
    const target = '#/shop?category=' + encodeURIComponent(category);
    if (location.hash === target) render();
    else location.hash = target;
  }
});

view.addEventListener('submit', e => {
  const data = e.target.dataset;
  if (data.news === undefined && data.upload === undefined) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  act(async () => {
    if (data.news !== undefined) {
      await api('/newsletter', 'POST', Object.fromEntries(new FormData(e.target)));
      say('You are on the list. Thank you.');
      e.target.reset();
      return;
    }
    const file = e.target.image.files[0];
    if (!file) throw Error('Choose an image to upload.');
    const response = await fetch(apiUrl(`/products/${data.upload}/image`), {
      method: 'POST',
      headers: { 'Content-Type': file.type, Authorization: `Bearer ${me().token}` },
      body: file
    });
    const result = await response.json().catch(() => ({ message: 'Upload failed. Try again.' }));
    if (!response.ok || !result.success) throw Error(result.message || 'Image upload failed.');
    say('Product image updated.');
  });
}, true);

const productEditor = pages.adminproducts;
pages.adminproducts = async id => `${await productEditor(id)}${id ? `<section class="admin-extra"><h3>Product image</h3><form data-upload="${esc(id)}"><input name="image" type="file" accept="image/jpeg,image/png,image/webp" required><button class="button" type="submit">Upload image</button></form></section>` : ''}`;
