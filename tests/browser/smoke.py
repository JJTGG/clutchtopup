"""Local-only Chromium smoke test. No production network or credentials."""
import base64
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

def page_for(browser, width=390, height=844):
    context = browser.new_context(viewport={"width": width, "height": height}, service_workers="block")
    # Only the two loopback HTTP origins are permitted by browser request routing.
    def local_only(route):
        u = urlsplit(route.request.url)
        if u.scheme == "http" and u.netloc in ("127.0.0.1:49101", "127.0.0.1:49102"):
            route.continue_()
        else:
            route.abort()
    context.route("**/*", local_only)
    return context, context.new_page()

def assert_layout(page, path, title):
    page.goto(APP + path)
    expect(page.get_by_role("heading", level=1, name=title)).to_be_visible()
    assert page.get_by_role("main").count() == 1
    assert page.get_by_role("navigation", name="Main navigation").count() == 1
    assert page.get_by_role("navigation", name="Footer navigation").count() == 1
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), (path, page.viewport_size)
    assert page.locator("body").evaluate("(el) => el.scrollWidth <= innerWidth"), (path, page.viewport_size)

def assert_marketplace(browser):
    categories = ["Gaming", "Mobile airtime", "Mobile data", "Gift cards & vouchers",
                  "Utilities", "Connectivity", "Mobility & transit"]
    for width, height in [(320, 720), (390, 844), (768, 1024), (1440, 900)]:
        ctx, page = page_for(browser, width, height)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        assert_layout(page, "/", "Your digital world, topped up.")
        expect(page.get_by_role("navigation", name="Main navigation").get_by_role("link", name="Marketplace")).to_have_attribute("aria-current", "page")
        nav = page.get_by_role("navigation", name="Main navigation")
        assert nav.locator("a").count() == 4
        if width <= 700:
            assert nav.evaluate("(el) => getComputedStyle(el).position") == "fixed"
            before = nav.bounding_box()
            assert abs(before["y"] + before["height"] - height) <= 1
            page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
            assert nav.bounding_box() == before
            support = page.get_by_role("link", name="WhatsApp", exact=True)
            support.scroll_into_view_if_needed()
            assert support.bounding_box()["y"] + support.bounding_box()["height"] <= before["y"], (width, support.bounding_box(), before)
            for item in nav.locator("a").all():
                assert item.bounding_box()["height"] >= 44
                assert item.bounding_box()["width"] >= 44
            page.evaluate("window.scrollTo(0, 0)")
        else:
            assert nav.evaluate("(el) => getComputedStyle(el).position") != "fixed"
        directory = page.get_by_role("region", name="Explore services")
        expect(directory.get_by_role("listitem")).to_have_count(7)
        catalogue = page.get_by_role("region", name="Gaming catalogue")
        assert catalogue.bounding_box()["y"] < directory.bounding_box()["y"]
        page.evaluate("document.fonts.ready")
        for family in ["Inter", "Manrope"]:
            assert page.evaluate("(family) => [...document.fonts].some(f => f.family === family && f.status === 'loaded')", family), family
        footer = page.get_by_role("contentinfo")
        for label, href in [
            ("clutchtopup@gmail.com", "mailto:clutchtopup@gmail.com"),
            ("+234 905 234 8572", "tel:+2349052348572"),
            ("WhatsApp", "https://wa.me/2349052348572"),
        ]:
            expect(footer.get_by_role("link", name=label, exact=True)).to_have_attribute("href", href)
        for name in categories:
            card = directory.get_by_role("listitem").filter(has=page.get_by_role("heading", name=name, exact=True))
            expect(card).to_have_count(1)
            if name == "Gaming":
                expect(card.get_by_role("link", name="Browse games")).to_have_attribute("href", "/games")
            else:
                expect(card.get_by_text("Not available", exact=True)).to_be_visible()
                assert card.locator("a, button, input, select, textarea, form, [tabindex]").count() == 0
        expect(page.get_by_role("heading", name="Synthetic game")).to_be_visible()
        # Keyboard bypass works; the focus indicator is not just a hover style.
        page.keyboard.press("Tab")
        expect(page.get_by_role("link", name="Skip to content")).to_be_focused()
        assert page.get_by_role("link", name="Skip to content").evaluate("(el) => getComputedStyle(el).outlineStyle !== 'none'")
        page.keyboard.press("Enter")
        expect(page.get_by_role("main")).to_be_focused()
        search=page.get_by_role("search", name="Search games")
        hero = page.locator(".market-hero").bounding_box()
        for control in [search.get_by_role("searchbox"), search.get_by_role("button", name="Search")]:
            box = control.bounding_box()
            assert box["x"] >= hero["x"] + 15 and box["x"] + box["width"] <= hero["x"] + hero["width"] - 15, (width, box, hero)
        search.get_by_role("searchbox").fill("SYNTHETIC")
        search.get_by_role("button", name="Search").click()
        page.wait_for_url(APP + "/games?q=SYNTHETIC")
        expect(page.get_by_role("heading", name="Synthetic game")).to_be_visible()
        expect(page.get_by_text("1 game found")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.get_by_role("searchbox").fill("not-a-match")
        page.get_by_role("button", name="Search").click()
        expect(page.get_by_text("No games match your search.")).to_be_visible()
        expect(page.get_by_role("heading", name="Synthetic game")).to_have_count(0)
        page.get_by_role("link", name="Clear search").click()
        page.wait_for_url(APP + "/games")
        expect(page.get_by_role("searchbox")).to_have_value("")
        expect(page.get_by_role("heading", name="Synthetic game")).to_be_visible()
        page.goto(APP + "/")
        directory.get_by_role("link", name="Browse games").click()
        page.wait_for_url(APP + "/games")
        expect(page.get_by_role("heading", name="Choose a game.")).to_be_visible()
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"], f"games-{width}.png"), full_page=True)
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"], f"games-viewport-{width}.png"))

        page.get_by_role("link").filter(has=page.get_by_role("heading", name="Synthetic game")).click()
        page.wait_for_url(APP + "/games/synthetic")
        assert_layout(page, "/games/synthetic", "Synthetic game")
        expect(nav.get_by_role("link", name="Gaming")).to_have_attribute("aria-current", "page")
        expect(page.locator(".game-hero .game-artwork")).to_be_visible()

        expect(page.get_by_role("heading", name="Unmapped fixture product")).to_have_count(0)
        expect(page.get_by_role("link", name="Select Synthetic top-up")).to_be_visible()
        page.get_by_role("searchbox").fill("unmapped")
        page.get_by_role("button", name="Search").click()
        expect(page.get_by_text("No top-ups match your search.")).to_be_visible()
        expect(page.get_by_role("link", name="Select Synthetic top-up")).to_have_count(0)
        page.get_by_role("link", name="Clear search").click()
        page.wait_for_url(APP + "/games/synthetic")
        expect(page.get_by_role("searchbox")).to_have_value("")
        page.get_by_role("searchbox").fill("top-up")
        page.get_by_role("button", name="Search").click()
        expect(page.get_by_role("link", name="Select Synthetic top-up")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"], f"topups-{width}.png"), full_page=True)
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"], f"topups-viewport-{width}.png"))

        assert_layout(page, "/auth/login", "Log in")
        assert_layout(page, "/auth/signup", "Create account")
        assert_layout(page, "/checkout/" + PRODUCT, "Prepare your top-up.")
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            # Optional local-only review; screenshots contain synthetic data.
            page.goto(APP + "/")
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"], f"marketplace-{width}.png"), full_page=True)
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"], f"marketplace-viewport-{width}.png"))
        assert not errors, errors
        ctx.close()
    ctx, page = page_for(browser)
    try:
        # The only external-looking requests are intercepted in the browser,
        # never sent over the network. No real game assets or user data.
        assert page.request.post(BACKEND + "/fixture/catalogue-mode", data={"mode": "artwork"}).ok
        png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM49tUWAAR9AfkPj2grAAAAAElFTkSuQmCC")
        def image_fixture(route):
            assert not route.request.headers.get("referer")
            if route.request.url.endswith("/ok.png"):
                route.fulfill(status=200, content_type="image/png", body=png)
            else:
                route.fulfill(status=404, body="")
        ctx.route("https://catalogue.example.invalid/**", image_fixture)
        for w in (320, 390, 768, 1440):
            page.set_viewport_size({"width": w, "height": 844})
            page.goto(APP + "/games")
            expect(page.locator(".game-card")).to_have_count(5)
            good = page.locator(".game-card").filter(has=page.get_by_role("heading", name="Fixture artwork", exact=True))
            bad = page.locator(".game-card").filter(has=page.get_by_role("heading", name="Fixture missing artwork", exact=True))
            invalid = page.locator(".game-card").filter(has=page.get_by_role("heading", name="Fixture invalid artwork", exact=True))
            good.scroll_into_view_if_needed()
            expect(good.locator("img")).to_be_visible()
            good.locator("img").evaluate("(el) => el.decode()")
            bad.scroll_into_view_if_needed()
            expect(bad.locator("img")).to_be_hidden()
            expect(bad.locator(".game-artwork")).to_be_visible()
            expect(invalid.locator("img")).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.goto(APP + "/")
        expect(page.locator(".market-game-grid .game-card")).to_have_count(4)
        assert page.request.post(BACKEND + "/fixture/catalogue-mode", data={"mode": "normal"}).ok
        for suffix in ["?q=game&q=credits", "?q=" + "x"*81, "?q=%00"]:
            page.goto(APP + "/games" + suffix)
            expect(page.get_by_text("Search could not be completed. Edit your search above.")).to_be_visible()
            expect(page.get_by_role("searchbox")).to_have_attribute("aria-invalid", "true")
            expect(page.get_by_role("heading", name="Synthetic game")).to_have_count(0)
        page.goto(APP + "/games?q=%3Cscript%3E")
        expect(page.get_by_text("No games match your search.")).to_be_visible()
        expect(page.get_by_role("searchbox")).to_have_value("<script>")
        page.goto(APP + "/games/synthetic?q=top-up&q=unmapped")
        expect(page.get_by_text("Search could not be completed. Edit your search above.")).to_be_visible()
        expect(page.get_by_role("link", name="Select Synthetic top-up")).to_have_count(0)
        for mode, message in [("empty", "No games are currently listed."), ("error", "The gaming catalogue could not be loaded. Please try again later.")]:
            assert page.request.post(BACKEND + "/fixture/catalogue-mode", data={"mode": mode}).ok
            for path in ["/", "/games"]:
                page.goto(APP + path)
                expect(page.get_by_text(message, exact=True)).to_be_visible()
                assert page.get_by_role("link").filter(has=page.get_by_role("heading", name="Synthetic game")).count() == 0
            page.goto(APP + "/")
            expect(page.get_by_role("region", name="Explore services").get_by_role("listitem")).to_have_count(7)
    finally:
        assert page.request.post(BACKEND + "/fixture/catalogue-mode", data={"mode": "normal"}).ok
        ctx.close()
    print("PASS: marketplace directory, unavailable category guards, keyboard skip link, empty/error states and customer layouts at 320/390/768/1440px")

with sync_playwright() as p:
    override = os.environ.get("CHROMIUM_PATH")
    browser = p.chromium.launch(**({"executable_path": override} if override else {}), args=["--disable-dev-shm-usage", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
    print("Native Chromium:", browser.version, flush=True)
    assert_marketplace(browser)
    ctx, page = page_for(browser)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(APP+"/games/synthetic")
    expect(page.get_by_text("Synthetic top-up")).to_be_visible()
    page.get_by_role("link", name="Select").click()
    expect(page.get_by_role("heading", name="Sign in before creating an order")).to_be_visible()
    expect(page.get_by_role("region", name="Synthetic top-up").get_by_text("NGN 10.25", exact=True)).to_be_visible()
    assert page.locator('input[name="idempotencyKey"]').count() == 0

    assert page.get_by_role("button", name="Create order").count() == 0
    page.get_by_role("link", name="Log in or create an account").click()
    login(page, "buyer")
    page.wait_for_url(CHECKOUT)
    expect(page.get_by_role("navigation", name="Main navigation").get_by_role("link", name="Account")).to_be_visible()
    expect(page.get_by_role("heading",name="Review your order")).to_be_visible()
    review=page.get_by_role("region",name="Review your order")
    expect(review.get_by_text("Not entered",exact=True)).to_be_visible()
    assert page.locator("form.checkout-form").count() == 1
    assert page.locator("form.checkout-form").evaluate("(f) => [...f.elements].filter(e => e.name === 'idempotencyKey').length === 1")

    # Bypass browser validation to prove the RPC still rejects an invalid
    # recipient and the mounted form retains its original idempotency key.
    key=page.locator('input[name="idempotencyKey"]').input_value()
    page.get_by_label("Player ID").evaluate("(el) => el.removeAttribute('pattern')")
    page.get_by_label("Player ID").fill("bad")
    page.get_by_role("button",name="Create order").click()
    expect(review.get_by_role("alert")).to_contain_text("Invalid checkout information.")
    expect(page.get_by_label("Player ID")).to_have_value("bad")
    expect(page.locator('input[name="idempotencyKey"]')).to_have_value(key)
    assert page.request.get(BACKEND+"/fixture/counts").json()=={"orders":0,"payments":0,"dispatches":0}
    page.get_by_label("Player ID").fill("000123")
    expect(review.get_by_text("000123",exact=True)).to_be_visible()
    assert "000123" not in page.url
    page.get_by_role("spinbutton", name="Quantity", exact=True).fill("0")
    expect(page.get_by_role("button", name="Create order")).to_be_disabled()
    expect(page.get_by_role("spinbutton", name="Quantity", exact=True)).to_have_attribute("aria-invalid", "true")
    expect(review.get_by_text("Unavailable", exact=True)).to_be_visible()

    page.get_by_role("spinbutton", name="Quantity", exact=True).fill("3")
    expect(review.get_by_text("NGN 30.75",exact=True)).to_be_visible()
    expect(page.get_by_role("spinbutton", name="Quantity", exact=True)).not_to_have_attribute("aria-invalid", "true")
    for width,height in [(320,720),(390,844),(768,1024),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(review.get_by_text("000123",exact=True)).to_be_visible()
        expect(review.get_by_text("NGN 30.75",exact=True)).to_be_visible()
        inputs = page.locator(".checkout-input-panel").bounding_box()
        preview = review.bounding_box()
        if width > 800:
            assert preview["x"] >= inputs["x"] + inputs["width"], (width, inputs, preview)
        else:
            assert preview["y"] >= inputs["y"] + inputs["height"], (width, inputs, preview)
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"checkout-{width}.png"),full_page=True)
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"checkout-viewport-{width}.png"))

    page.set_viewport_size({"width":390,"height":844})
    page.get_by_role("button", name="Create order").click()
    page.wait_for_url(APP+"/orders/**")
    order_url=page.url
    expect(page.get_by_role("heading",name="Awaiting payment")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    expect(page.get_by_text("Checkout unavailable")).to_be_visible()
    expect(page.get_by_role("button",name="Pay now")).to_have_count(0)
    expect(page.get_by_text("Waiting for payment",exact=True)).to_be_visible()
    expect(page.get_by_text("000123",exact=True)).to_have_count(0)
    # A browser-supplied query parameter cannot confer payment confirmation.
    page.goto(order_url+"?payment=success&status=paid")
    expect(page.get_by_role("heading",name="Awaiting payment")).to_be_visible()
    expect(page.get_by_role("button",name="Pay now")).to_have_count(0)
    page.get_by_role("link",name="Refresh order status").click()
    page.wait_for_url(order_url)
    expect(page.get_by_role("heading",name="Awaiting payment")).to_be_visible()
    for width, height in [(320,720),(390,844),(768,1024),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        summary = page.get_by_role("region", name="Order summary")
        tracking = page.get_by_role("region", name="Order tracking")
        guidance = page.get_by_role("region", name="Payment and delivery guidance")
        assert summary.evaluate("(el) => Boolean(el.compareDocumentPosition(document.querySelector('.order-message')) & Node.DOCUMENT_POSITION_FOLLOWING)")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        a, b = summary.bounding_box(), tracking.bounding_box()
        if width > 800:
            assert a["x"] + a["width"] <= b["x"]
        else:
            assert a["y"] + a["height"] <= b["y"]
        expect(guidance.get_by_text("Checkout unavailable")).to_be_visible()
        expect(summary.get_by_text("NGN 30.75",exact=True).last).to_be_visible()
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"order-{width}.png"),full_page=True)
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"order-viewport-{width}.png"))
    page.set_viewport_size({"width":390,"height":844})
    expect(page.locator(".order-summary-total").get_by_text("NGN 30.75",exact=True)).to_be_visible()
    page.get_by_role("main").get_by_role("link", name="Order history",exact=True).click()
    expect(page.get_by_role("heading",name="Order history")).to_be_visible()
    order_number=order_url.rsplit("/",1)[1]
    expect(page.get_by_role("link",name=order_number)).to_be_visible()
    expect(page.get_by_text("1 order on this page")).to_be_visible()
    expect(page.get_by_text("Order total",exact=True)).to_be_visible()
    row=page.get_by_role("list",name="Order records").get_by_role("listitem")
    expect(row.get_by_text("Awaiting payment",exact=True)).to_be_visible()
    expect(row.get_by_text("NGN 30.75",exact=True)).to_be_visible()
    expect(page.get_by_text("Order totals are not proof of payment.",exact=False)).to_be_visible()
    for width,height in [(320,720),(390,844),(768,1024),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert row.locator(".customer-order-identity").bounding_box()["x"] < row.locator(".customer-order-amount").bounding_box()["x"]
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"history-{width}.png"),full_page=True)
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"history-viewport-{width}.png"))
    page.set_viewport_size({"width":390,"height":844})
    page.get_by_role("link",name="My account").click()
    page.wait_for_url(APP+"/account")
    expect(page.get_by_role("heading",name="My account")).to_be_visible()
    expect(page.get_by_text("buyer@example.invalid",exact=True)).to_be_visible()
    expect(page.get_by_text("Verified",exact=True)).to_be_visible()
    recent=page.get_by_role("region",name="Recent orders")
    expect(recent.get_by_role("link",name=order_number)).to_be_visible()
    support=page.get_by_role("region",name="Need help?")
    expect(support.get_by_role("link",name="Email support")).to_have_attribute("href","mailto:clutchtopup@gmail.com")
    expect(support.get_by_role("link",name="WhatsApp support")).to_have_attribute("href","https://wa.me/2349052348572")
    expect(support.get_by_text("Never share passwords",exact=False)).to_be_visible()
    for width,height in [(320,720),(390,844),(768,1024),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(recent.get_by_role("link",name=order_number)).to_be_visible()
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"account-{width}.png"),full_page=True)
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"account-viewport-{width}.png"))
    page.set_viewport_size({"width":390,"height":844})
    page.goto(APP+"/orders?at=bad&id=bad")
    expect(page.get_by_text("This order history link is invalid.")).to_be_visible()
    expect(page.get_by_role("link",name=order_number)).to_have_count(0)
    page.goto(APP+"/orders?at=2020-01-01T00%3A00%3A00Z&id=a1000000-0000-4000-8000-000000000001")
    expect(page.get_by_text("No orders on this page.")).to_be_visible()
    page.get_by_role("link",name="Newest orders").click()
    expect(page.get_by_role("link",name=order_number)).to_be_visible()
    assert page.request.post(BACKEND+"/fixture/account-mode",data={"mode":"history_error"}).ok
    try:
        page.goto(APP+"/account")
        expect(page.get_by_text("Recent orders could not be loaded.")).to_be_visible()
        expect(page.get_by_text("No orders yet.")).to_have_count(0)
        expect(page.get_by_role("link",name=order_number)).to_have_count(0)
        page.goto(APP+"/orders")
        expect(page.get_by_text("Order history unavailable. Try again later.")).to_be_visible()
        expect(page.get_by_text("No orders on this page.")).to_have_count(0)
    finally:
        assert page.request.post(BACKEND+"/fixture/account-mode",data={"mode":"normal"}).ok
    page.goto(APP+"/account")
    expect(page.get_by_role("link",name=order_number)).to_be_visible()
    assert page.request.post(BACKEND+"/fixture/account-mode",data={"mode":"logout_error"}).ok
    try:
        page.get_by_role("button",name="Log out").click()
        page.wait_for_url(APP+"/auth/login?error=logout_failed")
        expect(page.get_by_text("We could not confirm sign-out.",exact=False)).to_be_visible()
    finally:
        assert page.request.post(BACKEND+"/fixture/account-mode",data={"mode":"normal"}).ok
    # SDK clears local cookies even when remote sign-out fails.
    page.goto(APP+"/account")
    page.wait_for_url(APP+"/auth/login")
    login(page,"buyer")
    page.wait_for_url(APP+"/account")
    page.get_by_role("button",name="Log out").click()
    page.wait_for_url(APP+"/auth/login")
    page.goto(APP+"/account")
    page.wait_for_url(APP+"/auth/login")
    page.goto(APP+"/orders")
    page.wait_for_url(APP+"/auth/login")
    assert not errors, errors
    ctx.close()
    ctx,page=page_for(browser)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(APP+"/auth/login")
    login(page,"other")
    page.wait_for_url(APP+"/account")
    expect(page.get_by_text("other@example.invalid",exact=True)).to_be_visible()
    expect(page.get_by_text("No orders yet.")).to_be_visible()
    expect(page.get_by_role("link",name=order_number)).to_have_count(0)
    page.goto(APP+"/orders")
    expect(page.get_by_text("No orders on this page.")).to_be_visible()
    page.goto(order_url)
    expect(page.get_by_text("This page could not be found.")).to_be_visible()
    for protected in ["/admin","/admin/operations","/admin/products","/admin/catalog","/admin/nexus","/admin/orders"]:
        page.goto(APP+protected)
        page.wait_for_url(APP+"/account?error=forbidden")
    ctx.close()
    ctx,page=page_for(browser)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(APP+"/auth/login?next=https://example.invalid")
    login(page,"admin")
    page.wait_for_url(APP+"/account")
    expect(page.get_by_text("No orders yet.")).to_be_visible()
    expect(page.get_by_role("link",name=order_number)).to_have_count(0)
    page.goto(APP+"/admin/operations")
    expect(page.get_by_role("heading",name="Operations review")).to_be_visible()
    nav=page.get_by_role("navigation",name="Administration navigation")
    expect(nav.get_by_role("link",name="Operations",exact=True)).to_have_attribute("aria-current","page")
    expect(nav.get_by_role("link")).to_have_count(7)
    expect(page.get_by_role("link",name="Skip to administration content")).to_have_attribute("href","#admin-content")
    expect(page.get_by_text("No cases on this page.")).to_be_visible()
    # Dashboard reads the same guarded queues; no financial writes.
    page.goto(APP+"/admin")
    expect(page.get_by_role("heading",name="Operations dashboard")).to_be_visible()
    expect(page.get_by_role("link",name="Overview",exact=True)).to_have_attribute("aria-current","page")
    expect(page.get_by_role("region",name="Review queues").get_by_role("link")).to_have_count(4)
    assert page.request.post(BACKEND+"/fixture/operations-mode",data={"mode":"payment_error"}).ok
    try:
        page.goto(APP+"/admin")
        expect(page.get_by_role("link").filter(has=page.get_by_role("heading",name="Payment verification")).get_by_text("Unavailable",exact=True)).to_be_visible()
        expect(page.get_by_role("link").filter(has=page.get_by_role("heading",name="Supplier dispatch")).get_by_text("0",exact=True)).to_be_visible()
        page.goto(APP+"/admin/operations")
        expect(page.get_by_text("Unable to verify the review queue.")).to_be_visible()
        expect(page.get_by_text("No cases on this page.")).to_have_count(0)
    finally:
        assert page.request.post(BACKEND+"/fixture/operations-mode",data={"mode":"normal"}).ok
    page.goto(APP+"/admin/operations?kind=bogus")
    expect(page.get_by_text("This review queue link is invalid.")).to_be_visible()
    page.goto(APP+"/admin/operations?kind=dispatch&at=bad&id=bad")
    expect(page.get_by_text("This review queue link is invalid.")).to_be_visible()
    assert page.request.post(BACKEND+"/fixture/operations-mode",data={"mode":"seed"}).ok
    page.goto(APP+"/admin")
    payment=page.get_by_role("link").filter(has=page.get_by_role("heading",name="Payment verification"))
    expect(payment.get_by_text("1",exact=True)).to_be_visible()
    expect(payment.get_by_text("1 not acknowledged on first page.")).to_be_visible()
    for width,height in [(320,720),(390,844),(768,1024),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"admin-dashboard-{width}.png"),full_page=True)
    payment.click()
    expect(page.get_by_role("heading",name="Unmatched order")).to_be_visible()
    expect(page.get_by_text("fixture-reference",exact=True)).to_be_visible()
    for width,height in [(320,720),(390,844),(768,1024),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"admin-review-{width}.png"),full_page=True)
    page.get_by_role("button",name="Acknowledge review").click()
    expect(page.get_by_text("Reviewed · current revision")).to_be_visible()
    expect(page.get_by_role("heading",name="Unmatched order")).to_be_visible()
    expect(page.get_by_role("button",name="Acknowledge review")).to_have_count(0)
    page.goto(APP+"/admin")
    expect(payment.get_by_text("0 not acknowledged on first page.")).to_be_visible()
    page.goto(APP+"/admin/orders")
    expect(page.get_by_role("heading",name="Order inspection")).to_be_visible()
    expect(page.get_by_role("link",name=order_number)).to_be_visible()
    search=page.get_by_role("search",name="Find order")
    search.get_by_role("searchbox").fill("not-found")
    search.get_by_role("button",name="Find order").click()
    expect(page.get_by_text("No matching orders.")).to_be_visible()
    page.goto(APP+"/admin/orders?q=%25")
    expect(page.get_by_text("Invalid order search or page link.")).to_be_visible()
    page.goto(APP+"/admin/orders?q="+order_number)
    expect(page.get_by_role("link",name=order_number)).to_be_visible()
    for width,height in [(320,720),(390,844),(768,1024),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"admin-orders-{width}.png"),full_page=True)
    page.get_by_role("link",name=order_number).click()
    expect(page.get_by_role("heading",name="Order evidence")).to_be_visible()
    expect(page.get_by_text("Payment not verified",exact=True)).to_be_visible()
    expect(page.get_by_text("No payment records.")).to_be_visible()
    expect(page.get_by_text("No transaction records.")).to_be_visible()
    expect(page.get_by_text("No refund records.")).to_be_visible()
    expect(page.get_by_text("000123",exact=True)).to_have_count(0)
    expect(page.get_by_role("button")).to_have_count(0)
    for width,height in [(320,720),(390,844),(768,1024),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"admin-evidence-{width}.png"),full_page=True)
    assert page.request.get(BACKEND+"/fixture/counts").json()=={"orders":1,"payments":0,"dispatches":0}
    assert page.request.post(BACKEND+"/fixture/confirm-buyer-order",data={}).ok
    page.goto(APP+"/admin/orders/"+order_number)
    expect(page.get_by_text("Payment evidence verified",exact=True)).to_be_visible()
    expect(page.get_by_role("region",name="Payment records").get_by_text("monnify · confirmed")).to_be_visible()
    expect(page.get_by_role("region",name="Transaction records").get_by_text("payment · confirmed")).to_be_visible()
    expect(page.get_by_role("region",name="Linked verification observations").get_by_text("NGN 30.75",exact=True)).to_be_visible()
    expect(page.get_by_text("Bank settlement is not verified by this screen.",exact=False)).to_be_visible()
    for width,height in [(320,720),(390,844),(768,1024),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
            page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"admin-evidence-{width}.png"),full_page=True)
    # Supplier pages are fixture-only: the registered provider is deliberately
    # unavailable and NEXUS_BASE_URL is absent from the isolated environment.
    for path,heading,current,shot in [
        ("/admin/products?created=1","Product catalog","Products","admin-products"),
        ("/admin/catalog?applied=1&created=999","Catalog sync","Catalog sync","admin-catalog"),
        ("/admin/nexus","Sandbox connection","Supplier diagnostics","admin-supplier"),
    ]:
        page.goto(APP+path)
        expect(page.get_by_role("heading",name=heading,exact=True)).to_be_visible()
        expect(nav.get_by_role("link",name=current,exact=True)).to_have_attribute("aria-current","page")
        if shot=="admin-products":
            expect(page.get_by_text("Creation request returned.",exact=False)).to_be_visible()
            expect(page.get_by_text("Product created.",exact=False)).to_have_count(0)
            expect(page.get_by_role("heading",name="Synthetic top-up",exact=True)).to_be_visible()
            expect(page.get_by_role("button",name="Deactivate",exact=True)).to_have_count(2)
        if shot=="admin-catalog":
            expect(page.get_by_text("Synchronization request returned.",exact=False)).to_be_visible()
            expect(page.get_by_text("999 created",exact=False)).to_have_count(0)
            expect(page.get_by_role("heading",name="Provider catalog unavailable")).to_be_visible()
            expect(page.get_by_role("button",name="Apply approved synchronization")).to_have_count(0)
        if shot=="admin-supplier":
            expect(page.get_by_role("heading",name="Catalog lookup blocked")).to_be_visible()
            expect(page.get_by_text("NEXUS_BASE_URL is not configured.",exact=True)).to_be_visible()
        for width,height in [(320,720),(390,844),(768,1024),(1440,900)]:
            page.set_viewport_size({"width":width,"height":height})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (path,width)
            if shot=="admin-products":
                form=page.locator(".admin-create-product")
                field=form.locator(".admin-fulfillment-field")
                assert field.bounding_box()["width"] >= form.bounding_box()["width"]-2
                assert form.get_by_role("button",name="Create active product").bounding_box()["y"] >= field.bounding_box()["y"]+field.bounding_box()["height"]
            if os.environ.get("CTU_UI_SCREENSHOT_DIR"):
                page.screenshot(path=os.path.join(os.environ["CTU_UI_SCREENSHOT_DIR"],f"{shot}-{width}.png"),full_page=True)
    page.goto(APP+"/admin/orders/does-not-exist")
    expect(page.get_by_text("This page could not be found.")).to_be_visible()
    assert page.request.post(APP+"/api/webhooks/monnify",data="{}").status==503
    assert page.request.post(APP+"/api/webhooks/nexus",data="{}").status==503
    ctx.close()
    browser.close()
    assert not errors, errors
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(BACKEND+"/fixture/counts", timeout=10) as resp:
        assert json.load(resp)=={"orders":1,"payments":1,"dispatches":0}
print("PASS: public catalog, verified sign-in checkout, exact total, real local order RPC, history, cross-account denial, admin gate, safe redirect and disabled webhooks")
