"""Native PostgreSQL contention checks. Only run against the disposable CI service."""
import hashlib
import os
from pathlib import Path
import re
import subprocess
import time

ROOT = Path(__file__).resolve().parents[2]
DB = "clutchtopup_concurrency"
CID = os.environ.get("CTU_TEST_POSTGRES_CONTAINER", "")
assert os.environ.get("GITHUB_ACTIONS") == "true", "CI service only"
assert re.fullmatch(r"[0-9a-f]{64}", CID), "Expected service container ID"
image = subprocess.check_output(
    ["docker", "inspect", "--format", "{{.Config.Image}}", CID], text=True
).strip()
assert image == "postgres:17", "Unexpected service image"
env = subprocess.check_output(
    ["docker", "inspect", "--format", "{{range .Config.Env}}{{println .}}{{end}}", CID],
    text=True,
).splitlines()
assert f"POSTGRES_DB={DB}" in env and "POSTGRES_PASSWORD=synthetic-local-only" in env

def command(app):
    return ["docker", "exec", "-i", "-e", f"PGAPPNAME={app}",
            "-e", "PGOPTIONS=-c statement_timeout=30000 -c idle_in_transaction_session_timeout=30000",
            CID, "psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose",
            "-h", "/var/run/postgresql", "-U", "postgres", "-d", DB]

def query(sql):
    result = subprocess.run(command("ctu_probe"), input=sql + "\n", text=True,
                            capture_output=True, timeout=40)
    if result.returncode:
        raise RuntimeError(result.stderr)
    return result.stdout.strip()

def expect(actual, expected):
    if actual != expected:
        raise AssertionError(f"expected {expected!r}, received {actual!r}")

def wait_for(sql, process):
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise AssertionError(f"Session exited before expected lock state: {process.stderr.read()}")
        if query(sql) == "t":
            return
        time.sleep(0.1)
    raise AssertionError("Did not observe expected backend lock state")

def race(first, second, error=None):
    """Hold a real transaction open; prove the second backend is blocked by it."""
    a = subprocess.Popen(command("ctu_first"), stdin=subprocess.PIPE,
                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    b = None
    try:
        a.stdin.write("BEGIN;\n" + first + "\n")
        a.stdin.flush()
        wait_for("select exists(select 1 from pg_stat_activity where "
                 "application_name='ctu_first' and state='idle in transaction');", a)
        b = subprocess.Popen(command("ctu_second"), stdin=subprocess.PIPE,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        b.stdin.write(second + "\n")
        b.stdin.close()
        b.stdin = None
        wait_for("select exists(select 1 from pg_stat_activity b join pg_stat_activity a "
                 "on a.pid=any(pg_blocking_pids(b.pid)) where b.application_name='ctu_second' "
                 "and a.application_name='ctu_first' and b.wait_event_type='Lock');", b)
        a.stdin.write("COMMIT;\n")
        a.stdin.flush()
        out_a, err_a = a.communicate(timeout=35)
        out_b, err_b = b.communicate(timeout=35)
        if a.returncode:
            raise AssertionError(err_a)
        if error:
            if b.returncode == 0 or error not in err_b:
                raise AssertionError(f"Expected second session error {error}: {out_b} {err_b}")
        elif b.returncode:
            raise AssertionError(err_b)
        return out_a.strip(), out_b.strip()
    finally:
        for p in (a, b):
            if p is not None and p.poll() is None:
                p.kill()
                p.wait(timeout=5)

expect(query("select current_database();"), DB)
expect(query("select current_setting('server_version_num')::int / 10000;"), "17")
expect(query("select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace "
             "where n.nspname in ('public','auth','private');"), "0")
print("Native PostgreSQL:", query("show server_version;"), flush=True)
for path in [
    "tests/fixtures/order-schema.sql", "tests/fixtures/payment-schema.sql",
    "tests/fixtures/confirmation-schema.sql", "tests/fixtures/fulfillment-schema.sql",
    "tests/fixtures/operations-schema.sql",
    "db/candidates/001_order_creation_v1.sql", "db/candidates/002_payment_initialization_v1.sql",
    "db/candidates/003_payment_confirmation_v1.sql", "db/candidates/004_fulfillment_integrity_v1.sql",
    "db/candidates/005_order_operations_v1.sql", "db/candidates/006_storefront_integration_v1.sql",
    "db/candidates/007_admin_order_inspection_v1.sql",
]:
    query((ROOT / path).read_text())

A = "91000000-0000-4000-8000-000000000001"
B = "91000000-0000-4000-8000-000000000002"
GAME = "92000000-0000-4000-8000-000000000001"
PRODUCT = "93000000-0000-4000-8000-000000000001"
PROVIDER = "94000000-0000-4000-8000-000000000001"
PROVIDER2 = "94000000-0000-4000-8000-000000000002"
MAP = "95000000-0000-4000-8000-000000000001"
MAP2 = "95000000-0000-4000-8000-000000000002"
query(f"""
insert into auth.users(id) values ('{A}'),('{B}');
insert into public.games(id,name,slug) values ('{GAME}','Concurrency fixture','race');
insert into public.products(id,game_id,name,slug,price,currency,fulfillment_config)
values ('{PRODUCT}','{GAME}','Concurrency fixture','race',10.25,'NGN','{{"fields":[],"regionRequired":false}}');
insert into public.catalog_providers(id,slug,name)
values ('{PROVIDER}','race-one','Race one'),('{PROVIDER2}','race-two','Race two');
insert into public.product_provider_mappings(id,product_id,provider_id,provider_product_id,currency,provider_cost)
values ('{MAP}','{PRODUCT}','{PROVIDER}','race-product','NGN',4),
       ('{MAP2}','{PRODUCT}','{PROVIDER2}','race-product','NGN',4);
insert into public.supplier_capacity_v1(provider_id,currency,remaining,valid_until)
values ('{PROVIDER}','NGN',8,clock_timestamp()+interval '4 minutes'),
       ('{PROVIDER2}','NGN',100,clock_timestamp()+interval '4 minutes');
""")

def order(key, qty=2, user=A):
    return (f"set request.jwt.claim.sub='{user}'; set role authenticated; "
            f"select order_id from public.create_order_v1('{PRODUCT}',{qty},'{{}}'::jsonb,'{key}');")

def service(sql):
    return "set role service_role; " + sql

def payment(oid):
    return service(f"select payment_id,disposition,merchant_reference from public.claim_payment_v1('{oid}','{A}');")

def enqueue(reference, merchant, key):
    digest = hashlib.sha256(key.encode()).hexdigest()
    return query(service(f"select event_id from public.enqueue_payment_verification_v1('reconciliation','{digest}','{reference}','{merchant}');"))

def confirm(event, reference, merchant):
    return service(f"select event_state,reason from public.reconcile_payment_v1('{event}','{reference}','{merchant}','PAID','20.50','NGN');")

def paid(key):
    oid = query(order(key))
    _, disposition, merchant = query(payment(oid)).split("|")
    expect(disposition, "initialize")
    reference = "MNFY-" + key
    event = enqueue(reference, merchant, key)
    expect(query(confirm(event, reference, merchant)), "confirmed|exact_payment_confirmed")
    return oid

def dispatch(oid, mapping=MAP):
    return service(f"select dispatch_id from public.claim_fulfillment_v1('{oid}','{mapping}','8.00');")

def counts():
    return query("select (select count(*) from public.orders), "
                 "(select count(*) from public.order_items), "
                 "(select count(*) from public.order_fulfillment_data);")

oid, replay = race(order("same"), order("same"))
expect(oid, replay)
expect(counts(), "1|1|1")
print("PASS concurrent identical order replay", flush=True)

race(order("conflict"), order("conflict", 3), error="CT003:")
expect(counts(), "2|2|2")
other = query(order("same", user=B))
assert other != oid
expect(counts(), "3|3|3")
print("PASS concurrent conflicting order key and account scoping", flush=True)

first, _ = race(payment(oid), payment(oid), error="CT012:")
pid, disposition, merchant = first.split("|")
expect(disposition, "initialize")
expect(query(f"select count(*) from public.payments where order_id='{oid}';"), "1")
print("PASS simultaneous payment claims", flush=True)

ref = "MNFY-race-confirm"
event = enqueue(ref, merchant, "same-event")
first, second = race(confirm(event, ref, merchant), confirm(event, ref, merchant))
expect(first, "confirmed|exact_payment_confirmed")
expect(second, "confirmed|already_recorded")
expect(query(f"select count(*) from public.transactions where order_id='{oid}';"), "1")
# Separate inbox IDs must also serialize on the same order/payment.
e1 = enqueue(ref, merchant, "different-event-1")
e2 = enqueue(ref, merchant, "different-event-2")
first, second = race(confirm(e1, ref, merchant), confirm(e2, ref, merchant))
expect(first, "confirmed|already_confirmed")
expect(second, "confirmed|already_confirmed")
expect(query(f"select count(*) from public.transactions where order_id='{oid}';"), "1")
print("PASS concurrent same-event and distinct-event reconciliation", flush=True)

# Distinct orders presenting the same provider reference: one wins the unique
# index; the losing transaction must roll back and be reviewable on retry.
cross_a, cross_b = query(order("cross-a")), query(order("cross-b"))
_, _, ma = query(payment(cross_a)).split("|")
_, _, mb = query(payment(cross_b)).split("|")
shared = "MNFY-cross-order"
ea, eb = enqueue(shared, ma, "cross-a"), enqueue(shared, mb, "cross-b")
race(confirm(ea, shared, ma), confirm(eb, shared, mb), error="23505:")
expect(query(f"select status::text from public.orders where id='{cross_b}';"), "pending")
expect(query(f"select count(*) from public.transactions where order_id in ('{cross_a}','{cross_b}');"), "1")
expect(query(f"select state from public.payment_verification_inbox_v1 where id='{eb}';"), "pending")
expect(query(confirm(eb, shared, mb)), "review|reference_owned_by_other_payment")
print("PASS concurrent cross-order provider reference collision and review recovery", flush=True)

other_paid = paid("capacity")
query("update public.supplier_capacity_v1 set valid_until=clock_timestamp()+interval '4 minutes';")
dispatch_id, _ = race(dispatch(oid), dispatch(other_paid), error="Supplier capacity unavailable.")
expect(query(f"select remaining::text from public.supplier_capacity_v1 where provider_id='{PROVIDER}';"), "0.00")
expect(query(f"select status::text from public.orders where id='{other_paid}';"), "paid")
expect(query("select count(*) from public.fulfillment_dispatch_v1;"), "1")
print("PASS competing orders cannot overspend shared capacity", flush=True)

# Race across distinct providers for the same order; capacity is available on both.
query(f"update public.supplier_capacity_v1 set remaining=8 where provider_id='{PROVIDER}';")
did, _ = race(dispatch(other_paid), dispatch(other_paid, MAP2), error="Order not dispatchable.")
expect(query(f"select count(*) from public.fulfillment_dispatch_v1 where order_id='{other_paid}';"), "1")
expect(query(f"select remaining::text from public.supplier_capacity_v1 where provider_id='{PROVIDER2}';"), "100.00")
print("PASS competing supplier mappings cannot double dispatch", flush=True)

external = query(f"select external_reference from public.fulfillment_dispatch_v1 where id='{dispatch_id}';")
observe = service(f"select dispatch_state from public.observe_fulfillment_v1('{dispatch_id}',"
                  f"'lookup','race-supplier','{external}','race-product',2,2,'8.00','NGN','completed','{{}}',null);")
first, second = race(observe, observe)
expect(first, "completed")
expect(second, "completed")
expect(query(f"select status::text from public.orders where id='{oid}';"), "completed")
expect(query(f"select count(*) from public.fulfillment_dispatch_v1 where order_id='{oid}';"), "1")
expect(query(f"select count(*) from public.transactions where order_id='{oid}';"), "1")
print("PASS concurrent delivery verification preserves single dispatch and credit", flush=True)

# A mismatched provider response must use the event's canonical merchant,
# not the returned merchant (which could belong to an unrelated order).
review_oid = query(order("review-race"))
review_pid, _, review_merchant = query(payment(review_oid)).split("|")
review_event = enqueue("MNFY-review-race", review_merchant, "review-race")
correct_event = enqueue("MNFY-review-race", review_merchant, "review-correct")
first, second = race(confirm(review_event, "MNFY-wrong", merchant),
                     confirm(correct_event, "MNFY-review-race", review_merchant))
expect(first, "review|provider_identity_mismatch")
expect(second, "review|unresolved_prior_review")
expect(query(f"select payment_id::text from public.payment_verification_observations_v1 where inbox_id='{review_event}';"), review_pid)
expect(query(f"select count(*) from public.transactions where order_id='{review_oid}';"), "0")
print("PASS mismatched provider review serializes with exact confirmation and binds canonical payment", flush=True)

# A new inbox insertion must acquire the same order lock before a claim.
hold = paid("pending-hold")
hm = query(f"select metadata->>'merchant_reference' from public.payments where order_id='{hold}';")
digest = hashlib.sha256(b"pending-hold-new").hexdigest()
enqueue_sql = service(f"select event_id from public.enqueue_payment_verification_v1('reconciliation','{digest}','MNFY-pending-hold','{hm}');")
query(f"update public.supplier_capacity_v1 set remaining=100,valid_until=clock_timestamp()+interval '4 minutes' where provider_id='{PROVIDER}';")
pending_id, _ = race(enqueue_sql, dispatch(hold), error="Verified payment required.")
expect(query(f"select count(*) from public.fulfillment_dispatch_v1 where order_id='{hold}';"), "0")
expect(query(f"select remaining::text from public.supplier_capacity_v1 where provider_id='{PROVIDER}';"), "100.00")
expect(query(f"select payment_state from private.order_state_v1('{hold}');"), "review")
expect(query(confirm(pending_id, "MNFY-pending-hold", hm)), "confirmed|already_confirmed")
expect(query(f"select payment_state from private.order_state_v1('{hold}');"), "confirmed")
print("PASS pending verification blocks concurrent dispatch without spending; benign verification clears hold", flush=True)

# If a claim wins first, it is durable; later verification cannot undo or
# replenish it. No provider invocation follows from this synthetic claim.
late_digest = hashlib.sha256(b"late-review").hexdigest()
late_enqueue = service(f"select event_id from public.enqueue_payment_verification_v1('reconciliation','{late_digest}','MNFY-pending-hold','{hm}');")
hold_dispatch, late_event = race(dispatch(hold), late_enqueue)
expect(query(f"select remaining::text from public.supplier_capacity_v1 where provider_id='{PROVIDER}';"), "92.00")
late_external = query(f"select external_reference from public.fulfillment_dispatch_v1 where id='{hold_dispatch}';")
late_observe = service(f"select dispatch_state,reason from public.observe_fulfillment_v1('{hold_dispatch}',"
                       f"'lookup','race-late','{late_external}','race-product',2,2,'8.00','NGN','completed','{{}}',null);")
# Force actual concurrent review and observation, not just sequential rejection.
first, second = race(confirm(late_event, "MNFY-mismatched", hm), late_observe)
expect(first, "review|provider_identity_mismatch")
expect(second, "review|payment_or_order_changed")
expect(query(f"select status::text from public.orders where id='{hold}';"), "processing")
expect(query(f"select count(*) from public.transactions where order_id='{hold}';"), "1")
expect(query(f"select remaining::text from public.supplier_capacity_v1 where provider_id='{PROVIDER}';"), "92.00")
print("PASS claim-first ordering holds later conflicting review; no delivery or capacity release", flush=True)

# Inspect a paid order with a pending event before any review is recorded.
pending_delivery = paid("pending-delivery")
pending_dispatch = query(dispatch(pending_delivery))
pm = query(f"select metadata->>'merchant_reference' from public.payments where order_id='{pending_delivery}';")
pe = enqueue("MNFY-pending-delivery", pm, "pending-delivery-new")
px = query(f"select external_reference from public.fulfillment_dispatch_v1 where id='{pending_dispatch}';")
ob = service(f"select dispatch_state from public.observe_fulfillment_v1('{pending_dispatch}',"
             f"'lookup','pending-supplier','{px}','race-product',2,2,'8.00','NGN','completed','{{}}',null);")
try:
    query(ob)
except RuntimeError as exc:
    assert "Payment verification pending." in str(exc), str(exc)
else:
    raise AssertionError("Pending payment verification permitted delivery")
expect(query(f"select state from public.fulfillment_dispatch_v1 where id='{pending_dispatch}';"), "claimed")
expect(query(confirm(pe, "MNFY-pending-delivery", pm)), "confirmed|already_confirmed")
expect(query(ob), "completed")
print("PASS pending verification defers supplier completion without irreversible review", flush=True)

# New admin read path is enforced by native PostgreSQL independently of UI.
ADMIN = "91000000-0000-4000-8000-000000000003"
query(f"insert into auth.users(id) values ('{ADMIN}'); insert into public.roles(name) values ('admin'); "
      f"insert into public.user_roles(user_id,role_id) select '{ADMIN}',id from public.roles where name='admin';")
number = query(f"select order_number from public.orders where id='{pending_delivery}';")
for role_query in [
    f"set request.jwt.claim.sub='{A}'; set role authenticated; select public.admin_order_v1('{number}');",
    f"set request.jwt.claim.sub='{A}'; set role authenticated; select private.admin_order_v1('{number}');",
    f"set role service_role; select public.admin_order_v1('{number}');",
    f"set request.jwt.claim.sub='{ADMIN}'; set request.jwt.claim.is_anonymous='true'; set role authenticated; select public.admin_order_v1('{number}');",
]:
    try:
        query(role_query)
    except RuntimeError as exc:
        assert "42501" in str(exc), str(exc)
    else:
        raise AssertionError("Unauthorized admin inspection permitted")
admin_prefix = f"set request.jwt.claim.sub='{ADMIN}'; set role authenticated; "
expect(query(admin_prefix + f"select total from public.admin_orders_v1('{number}',null,null);"), "20.50")
expect(query(admin_prefix + f"select public.admin_order_v1('{number}')->>'payment_state';"), "confirmed")
expect(query(admin_prefix + f"select public.admin_order_v1('{number}')->>'can_pay';"), "false")
print("PASS native admin inspection role denial and verified internal evidence", flush=True)
