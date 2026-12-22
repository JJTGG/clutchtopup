"""Local-only Chromium smoke test. No production network or credentials."""
import json
import os
import urllib.request
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlsplit

APP = "http://127.0.0.1:49102"
BACKEND = "http://127.0.0.1:49101"
PRODUCT = "a3000000-0000-4000-8000-000000000001"
CHECKOUT = APP + "/checkout/" + PRODUCT

def login(page, name):
    page.get_by_label("Email").fill(name + "@example.invalid")
    page.get_by_label("Password").fill("fixture-password")
    page.get_by_role("button", name="Log in").click()

def page_for(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    # Only the two loopback HTTP origins are permitted by browser request routing.
    def local_only(route):
        u = urlsplit(route.request.url)
        if u.scheme == "http" and u.netloc in ("127.0.0.1:49101", "127.0.0.1:49102"):
            route.continue_()
        else:
            route.abort()
    context.route("**/*", local_only)
    return context, context.new_page()

with sync_playwright() as p:
    override = os.environ.get("CHROMIUM_PATH")
    browser = p.chromium.launch(**({"executable_path": override} if override else {}), args=["--disable-dev-shm-usage", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
    print("Native Chromium:", browser.version, flush=True)
    ctx, page = page_for(browser)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(APP+"/games/synthetic")
    expect(page.get_by_text("Synthetic top-up")).to_be_visible()
    page.get_by_role("link", name="Select").click()
    expect(page.get_by_role("heading", name="Sign in before creating an order")).to_be_visible()
    assert page.get_by_role("button", name="Create order").count() == 0
    page.get_by_role("link", name="Log in or create an account").click()
    login(page, "buyer")
    page.wait_for_url(CHECKOUT)
    page.get_by_label("Player ID").fill("000123")
    page.get_by_label("Quantity").fill("0")
    expect(page.get_by_role("button", name="Create order")).to_be_disabled()
    page.get_by_label("Quantity").fill("3")
    expect(page.get_by_text("NGN 30.75",exact=True)).to_be_visible()
    page.get_by_role("button", name="Create order").click()
    page.wait_for_url(APP+"/orders/**")
    order_url=page.url
    expect(page.get_by_role("heading",name="Awaiting payment")).to_be_visible()
    expect(page.get_by_text("Checkout unavailable")).to_be_visible()
    expect(page.locator(".order-summary-total").get_by_text("NGN 30.75",exact=True)).to_be_visible()
    page.get_by_role("main").get_by_role("link", name="Order history",exact=True).click()
    expect(page.get_by_role("heading",name="Order history")).to_be_visible()
    expect(page.get_by_text(order_url.rsplit("/",1)[1])).to_be_visible()
    assert not errors, errors
    ctx.close()
    ctx,page=page_for(browser)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(APP+"/auth/login")
    login(page,"other")
    page.wait_for_url(APP+"/account")
    page.goto(APP+"/orders")
    expect(page.get_by_text("No orders on this page.")).to_be_visible()
    page.goto(order_url)
    expect(page.get_by_text("This page could not be found.")).to_be_visible()
    page.goto(APP+"/admin/operations")
    page.wait_for_url(APP+"/account?error=forbidden")
    ctx.close()
    ctx,page=page_for(browser)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(APP+"/auth/login?next=https://example.invalid")
    login(page,"admin")
    page.wait_for_url(APP+"/account")
    page.goto(APP+"/admin/operations")
    expect(page.get_by_role("heading",name="Operations review")).to_be_visible()
    expect(page.get_by_text("No cases on this page.")).to_be_visible()
    assert page.request.post(APP+"/api/webhooks/monnify",data="{}").status==503
    assert page.request.post(APP+"/api/webhooks/nexus",data="{}").status==503
    ctx.close()
    browser.close()
    assert not errors, errors
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(BACKEND+"/fixture/counts", timeout=10) as resp:
        assert json.load(resp)=={"orders":1,"payments":0,"dispatches":0}
print("PASS: public catalog, verified sign-in checkout, exact total, real local order RPC, history, cross-account denial, admin gate, safe redirect and disabled webhooks")
