# API
Responses: `{success, data}` or `{success:false, message}`. Protected routes need `Authorization: Bearer <token>`.

**Public:** POST /api/auth/register, /api/auth/login, /api/newsletter, /api/contact. GET /api/categories, /api/brands, /api/products (search, category, brand, min, max, rating, stock, discount, sort=low|high|new|best|rated, page), /api/products/:id

**Customer:** GET/PUT /api/profile; PUT /api/profile/password; GET/POST /api/addresses; PUT/DELETE /api/addresses/:id; GET/POST /api/cart; DELETE /api/cart/:itemId; GET/POST /api/wishlist; DELETE /api/wishlist/:productId; POST /api/products/:id/reviews; GET/POST /api/orders; GET /api/orders/:id; POST /api/orders/:id/cancel

**Admin:** GET /api/admin/dashboard, /api/admin/orders (search, status), /api/admin/products, /api/admin/messages; PUT /api/admin/orders/:id/status; POST /api/products, /api/products/:id/image, /api/categories; PUT/DELETE /api/products/:id, /api/categories/:id; GET /api/admin/reviews, /api/admin/reports (from, to); DELETE /api/admin/reviews/:id

Logout is done in the browser by discarding the token. POST /api/cart sets the quantity.
