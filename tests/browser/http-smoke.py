"""HTTP/form integration test of the compiled app; no browser runtime needed."""
from html.parser import HTMLParser
from http.cookiejar import CookieJar
from urllib.request import build_opener, HTTPCookieProcessor, ProxyHandler, Request, HTTPRedirectHandler
from urllib.error import HTTPError
from urllib.parse import urlencode
import json
import uuid

APP="http://127.0.0.1:49102"
BACKEND="http://127.0.0.1:49101"
PRODUCT="a3000000-0000-4000-8000-000000000001"
CHECKOUT=APP+"/checkout/"+PRODUCT

class Forms(HTMLParser):
    def __init__(self):
        super().__init__(); self.forms=[]; self.form=None
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="form": self.form={}
        elif tag=="input" and self.form is not None and a.get("name"):
            self.form[a["name"]]=a.get("value","")
    def handle_endtag(self,tag):
        if tag=="form" and self.form is not None:
            self.forms.append(self.form);self.form=None

class RenderedText(HTMLParser):
    # React may insert comments between adjacent text nodes. Test the HTML
    # text rather than relying on source-string adjacency or RSC script data.
    def __init__(self):
        super().__init__(); self.parts=[]; self.ignored=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style"): self.ignored+=1
    def handle_endtag(self,tag):
        if tag in ("script","style"): self.ignored-=1
    def handle_data(self,data):
        if not self.ignored: self.parts.append(data)

def rendered_text(html):
    parser=RenderedText();parser.feed(html);parser.close()
    return "".join(parser.parts)

class LocalOnlyRedirect(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        if not newurl.startswith(APP+"/") and not newurl.startswith(BACKEND+"/"):
            raise AssertionError("External redirect blocked")
        return super().redirect_request(req,fp,code,msg,headers,newurl)
def client():
    return build_opener(ProxyHandler({}),HTTPCookieProcessor(CookieJar()),LocalOnlyRedirect())
def fetch(c,url,data=None,headers=None):
    assert url.startswith(APP+"/") or url.startswith(BACKEND+"/")
    try:
        with c.open(Request(url,data=data,headers=headers or {}),timeout=15) as r:
            assert r.url.startswith(APP+"/") or r.url.startswith(BACKEND+"/")
            return r.status,r.url,r.read().decode()
    except HTTPError as e:
        return e.code,e.url,e.read().decode()
def form(c,url,selector,values):
    status,_,html=fetch(c,url);assert status==200,status
    parser=Forms();parser.feed(html)
    fields=next(f for f in parser.forms if selector in f)
    fields.update(values)
    boundary="CTUFixture"+uuid.uuid4().hex
    data=b"".join((f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").encode() for k,v in fields.items())+f"--{boundary}--\r\n".encode()
    return fetch(c,url,data,{"Content-Type":"multipart/form-data; boundary="+boundary,"Origin":APP})
def login(c,name,next_path="/account"):
    return form(c,APP+"/auth/login?"+urlencode({"next":next_path}),"email",{"email":name+"@example.invalid","password":"fixture-password"})

c=client()
code,_,html=fetch(c,APP+"/");assert code==200 and "Your digital world" in html and "Synthetic game" in html
assert html.count('class="category-card category-card-unavailable"')==6 and "Not available" in html
code,_,html=fetch(c,APP+"/airtime");assert code==404 or "This page could not be found" in html
for mode,message in [("empty","No games are currently listed."),("error","The gaming catalogue could not be loaded. Please try again later.")]:
    assert fetch(c,BACKEND+"/fixture/catalogue-mode",json.dumps({"mode":mode}).encode(),{"Content-Type":"application/json"})[0]==200
    for path in ["/","/games"]:
        code,_,html=fetch(c,APP+path);assert code==200 and message in html and "Synthetic game" not in html
assert fetch(c,BACKEND+"/fixture/catalogue-mode",b'{"mode":"normal"}',{"Content-Type":"application/json"})[0]==200
for path,message in [
    ("/games?q=SYNTHETIC","1 game found"),
    ("/games?q=nomatch","No games match your search."),
    ("/games?q=one&q=two","Search could not be completed."),
    ("/games/synthetic?q=top-up","1 top-up found"),
    ("/games/synthetic?q=unmapped","No top-ups match your search."),
]:
    code,_,html=fetch(c,APP+path)
    assert code==200, (path,code)
    assert message in rendered_text(html), (path,message)
    assert "Unmapped fixture product" not in html, path
code,_,html=fetch(c,APP+"/games/synthetic");assert code==200 and "Synthetic top-up" in html and "Unmapped fixture product" not in html
code,_,html=fetch(c,CHECKOUT);assert code==200 and "Sign in before creating an order" in html and 'name="idempotencyKey"' not in html
code,url,html=login(c,"buyer","/checkout/"+PRODUCT);assert code==200 and url==CHECKOUT,(code,url)
assert 'name="idempotencyKey"' in html
assert "Review your order" in rendered_text(html) and "Creating an order does not take payment." in rendered_text(html)
code,_,html=form(c,CHECKOUT,"idempotencyKey",{"player":"000123","quantity":"0"})
assert code==200 and "Invalid quantity." in rendered_text(html),code
assert json.loads(fetch(c,BACKEND+"/fixture/counts")[2])=={"orders":0,"payments":0,"dispatches":0}
code,url,html=form(c,CHECKOUT,"idempotencyKey",{"player":"000123","quantity":"3"})
assert code==200 and url.startswith(APP+"/orders/"),(code,url,html[:200])
order_url=url
assert "Awaiting payment" in html and "Checkout unavailable" in html and "NGN 30.75" in html
code,_,html=fetch(c,order_url+"?payment=success&status=paid")
assert code==200 and "Awaiting payment" in rendered_text(html) and "Refresh order status" in rendered_text(html)
assert "Pay now" not in rendered_text(html) and "000123" not in html
code,_,html=fetch(c,APP+"/orders");assert code==200 and order_url.rsplit("/",1)[1] in html
order_number=order_url.rsplit("/",1)[1]
code,_,html=fetch(c,APP+"/account");assert code==200 and order_number in html and "buyer@example.invalid" in html and "Recent orders" in html
assert "000123" not in html
code,_,html=fetch(c,APP+"/orders?at=bad&id=bad");assert code==200 and "This order history link is invalid." in rendered_text(html) and order_number not in html
assert fetch(c,BACKEND+"/fixture/account-mode",b'{"mode":"history_error"}',{"Content-Type":"application/json"})[0]==200
try:
    code,_,html=fetch(c,APP+"/account");assert code==200 and "Recent orders could not be loaded." in rendered_text(html) and "No orders yet." not in rendered_text(html)
    code,_,html=fetch(c,APP+"/orders");assert code==200 and "Order history unavailable. Try again later." in rendered_text(html)
finally:
    assert fetch(c,BACKEND+"/fixture/account-mode",b'{"mode":"normal"}',{"Content-Type":"application/json"})[0]==200
other=client();code,url,html=login(other,"other");assert code==200 and url==APP+"/account"
assert "No orders yet." in rendered_text(html) and order_number not in html
code,_,html=fetch(other,order_url);assert code==404 or "This page could not be found" in html
code,url,_=fetch(other,APP+"/admin/operations");assert code==200 and url==APP+"/account?error=forbidden",(code,url)
admin=client();code,url,_=login(admin,"admin","https://example.invalid");assert code==200 and url==APP+"/account"
code,_,html=fetch(admin,APP+"/admin/operations");assert code==200 and "Operations review" in html
code,_,html=fetch(admin,APP+"/admin");assert code==200 and "Operations dashboard" in rendered_text(html)
code,_,html=fetch(admin,APP+"/admin/operations?kind=bogus");assert code==200 and "This review queue link is invalid." in rendered_text(html)
assert fetch(admin,BACKEND+"/fixture/operations-mode",b'{"mode":"payment_error"}',{"Content-Type":"application/json"})[0]==200
try:
    code,_,html=fetch(admin,APP+"/admin");assert code==200 and "Unavailable" in rendered_text(html)
    code,_,html=fetch(admin,APP+"/admin/operations");assert code==200 and "Unable to verify the review queue." in rendered_text(html) and "No cases on this page." not in rendered_text(html)
finally:
    assert fetch(admin,BACKEND+"/fixture/operations-mode",b'{"mode":"normal"}',{"Content-Type":"application/json"})[0]==200
assert fetch(admin,BACKEND+"/fixture/operations-mode",b'{"mode":"seed"}',{"Content-Type":"application/json"})[0]==200
code,_,html=fetch(admin,APP+"/admin/operations");assert code==200 and "fixture-reference" in rendered_text(html)
code,url,html=fetch(other,APP+"/admin");assert url==APP+"/account?error=forbidden" and "fixture-reference" not in html
code,_,html=fetch(admin,APP+"/admin/orders");assert code==200 and order_number in html
code,_,html=fetch(admin,APP+"/admin/orders?q=does-not-exist");assert code==200 and "No matching orders." in rendered_text(html)
code,_,html=fetch(admin,APP+"/admin/orders?q=%25");assert code==200 and "Invalid order search or page link." in rendered_text(html)
code,_,html=fetch(admin,APP+"/admin/orders/"+order_number);assert code==200 and "Payment not verified" in rendered_text(html) and "000123" not in html
code,url,html=fetch(other,APP+"/admin/orders/"+order_number);assert url==APP+"/account?error=forbidden" and "Order evidence" not in html
assert fetch(admin,APP+"/api/webhooks/monnify",b"{}",{"Content-Type":"application/json"})[0]==503
assert fetch(admin,APP+"/api/webhooks/nexus",b"{}",{"Content-Type":"application/json"})[0]==503
assert json.loads(fetch(c,BACKEND+"/fixture/counts")[2])=={"orders":1,"payments":0,"dispatches":0}
print("PASS: compiled HTTP catalog, verified login and checkout, exact order total, ownership, admin gate, local redirect and disabled payments/supplier")
