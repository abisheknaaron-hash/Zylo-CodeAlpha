import os
import uuid
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); g=b.new_page(viewport={'width':375,'height':800}); errors=[]; failed_api=[]
    g.on('pageerror',lambda e:errors.append(str(e)))
    g.on('response',lambda r:failed_api.append(f'{r.status} {r.url}') if '/api/' in r.url and r.status>=400 else None)
    g.set_default_timeout(8000)
    u=os.environ.get('ZYLO_BASE_URL','http://localhost:3111').rstrip('/')+'/'
    email=f'browser-{uuid.uuid4().hex}@test.local'
    def step(n):
        wide=g.evaluate('document.documentElement.scrollWidth>innerWidth')
        assert not wide, f'{n} has horizontal overflow'
        print('ok',n)
    g.goto(u); g.wait_for_selector('.hero'); step('home')
    g.goto(u+'#/categories'); g.wait_for_selector('.category-card'); step('categories')
    category_link=g.locator('.category-card').first.get_attribute('href')
    g.goto(u+category_link); g.wait_for_selector('[name=brand]')
    g.select_option('[name=category]','')
    g.fill('#shop-search','earbuds'); g.press('#shop-search','Enter')
    g.wait_for_selector('.card'); step('search')
    g.goto(u+'#/shop'); g.wait_for_selector('[name=brand]'); step('shop')
    g.click('.card .product-image-link'); g.wait_for_selector('.product-detail'); step('product detail')
    g.click('[data-buy]:not([disabled])'); g.wait_for_selector('text=Added to cart')
    g.goto(u+'#/cart'); g.wait_for_selector('[data-gqty]')
    g.fill('[data-gqty]','2'); g.dispatch_event('[data-gqty]','change')
    assert g.input_value('[data-gqty]')=='2'
    g.click('[data-gremove]'); g.wait_for_selector('text=Your cart is empty')
    g.goto(u+'#/shop'); g.wait_for_selector('[name=brand]')
    g.click('[data-add]:not([disabled])'); g.wait_for_selector('text=Added to cart'); step('guest cart')
    g.goto(u+'#/register'); assert g.is_visible('#register-panel'); step('register route')
    g.goto(u+'#/login')
    assert g.is_visible('#login-panel') and not g.is_visible('#register-panel')
    g.set_viewport_size({'width':1366,'height':900})
    offset=g.evaluate("Math.abs((document.querySelector('.auth-panel').getBoundingClientRect().top+document.querySelector('.auth-panel').getBoundingClientRect().height/2)-((document.querySelector('.site-header').getBoundingClientRect().bottom+innerHeight)/2))")
    assert offset < 1, f'Auth panel is not vertically centered below the header: {offset}px'
    g.set_viewport_size({'width':375,'height':800})
    g.get_by_role('tab',name='Create account').click()
    assert g.is_visible('#register-panel') and not g.is_visible('#login-panel')
    g.get_by_role('tab',name='Login').press('ArrowRight')
    assert g.is_visible('#register-panel')
    g.get_by_role('tab',name='Login').click()
    g.click('[data-password-toggle="login-password"]')
    assert g.get_attribute('#login-password','type')=='text'
    g.click('[data-password-toggle="login-password"]')
    assert g.get_attribute('#login-password','type')=='password'
    g.get_by_role('tab',name='Create account').click()
    for k,v in dict(name='Test',email=email,phone='9999999999',password='password123',confirm='password123').items(): g.fill(f'#register [name={k}]',v)
    g.click('#register button'); g.wait_for_selector('.hero'); step('register')
    g.goto(u+'#/shop'); g.wait_for_selector('.card')
    g.click('[data-wish]'); g.wait_for_selector('text=Saved to wishlist')
    g.goto(u+'#/wishlist'); g.wait_for_selector('.row'); step('wishlist')
    g.click('[data-unwish]'); g.wait_for_selector('text=Nothing saved yet')
    g.goto(u+'#/cart'); g.wait_for_selector('#checkout'); step('cart')
    for k,v in dict(fullName='Test',email=email,phone='9999999999',address='1 Street',city='City',state='State',pin='600001').items(): g.fill(f'#checkout [name={k}]',v)
    g.click('#checkout button'); g.wait_for_selector('text=Tracking')
    assert 'Payment method: COD' in g.locator('.order-detail').inner_text()
    assert 'Payment status: PENDING' in g.locator('.order-detail').inner_text()
    step('checkout')
    g.goto(u+'#/orders'); g.wait_for_selector('.order-card')
    assert 'COD payment: PENDING' in g.locator('.order-card').first.inner_text()
    g.goto(u+'#/profile'); g.click('[data-out]'); g.goto(u+'#/login')
    g.fill('#login [name=email]',email); g.fill('#login [name=password]','password123'); g.click('#login button[type=submit]'); g.wait_for_selector('.hero')
    g.goto(u+'#/profile'); g.wait_for_selector('text='+email); step('customer profile and login')
    g.click('[data-out]'); g.goto(u+'#/login')
    g.fill('#login [name=email]','admin@test.local'); g.fill('#login [name=password]','test-only-password'); g.click('#login button[type=submit]'); g.wait_for_selector('.hero')
    g.goto(u+'#/admin'); g.wait_for_selector('text=Contact messages'); step('admin dashboard')
    g.goto(u+'#/adminproducts'); g.wait_for_selector('.admin-tabs'); g.wait_for_selector('[data-product]'); step('admin products')
    g.goto(u+'#/adminorders'); g.select_option('[data-status]','Confirmed')
    g.wait_for_function("document.querySelector('[data-status]')?.value==='Confirmed'")
    assert g.locator('.row',has_text='COD payment: PENDING').count()>0
    step('order status')
    g.goto(u+'#/adminreports'); g.wait_for_selector('text=Sales report'); step('reports')
    assert not errors, f'Browser errors: {errors}'
    assert not failed_api, f'Failed API requests: {failed_api}'
    failed_before=len(failed_api)
    g.evaluate("localStorage.removeItem('zylo'); localStorage.setItem('zcart', '{\"1\":1}')")
    g.route('**/api/**',lambda route:route.fulfill(status=503,content_type='application/json',body='{"success":false,"message":"Database unavailable"}'))
    g.goto(u+'#/cart'); g.wait_for_selector('.error-state')
    assert 'Your bag is temporarily unavailable.' in g.locator('.error-state').inner_text()
    g.goto(u+'#/'); g.wait_for_selector('.hero'); g.wait_for_selector('.service-notice')
    assert g.locator('.error-state').count()==0
    assert 'not being replaced with sample data' in g.locator('.service-notice').inner_text()
    g.goto(u+'#/shop'); g.wait_for_selector('.error-state')
    assert 'Shop all is temporarily unavailable.' in g.locator('.error-state').inner_text()
    g.goto(u+'#/categories'); g.wait_for_selector('.error-state')
    assert 'Categories is temporarily unavailable.' in g.locator('.error-state').inner_text()
    g.unroute('**/api/**')
    assert len(failed_api)>failed_before
    step('catalog/cart outage fallback')
    b.close()
