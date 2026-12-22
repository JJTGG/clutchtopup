-- REVIEW CANDIDATE ONLY. No supplier is enabled or funded by this SQL.
BEGIN;
DO $$
BEGIN
  IF to_regprocedure('public.reconcile_payment_v1(uuid,text,text,text,text,text)') IS NULL
     OR to_regclass('public.fulfillment_requests') IS NULL
     OR to_regclass('public.fulfillment_provider_orders') IS NULL THEN
    RAISE EXCEPTION 'Fulfillment prerequisites missing.';
  END IF;
END;
$$;

-- Local spend limit, not a supplier account balance. No rows seeded.
-- A future audited replenishment procedure must establish real capacity.
CREATE TABLE public.supplier_capacity_v1 (
  provider_id uuid PRIMARY KEY REFERENCES public.catalog_providers(id),
  currency text NOT NULL CHECK(currency='NGN'),
  remaining numeric(18,2) NOT NULL CHECK(remaining>=0 AND remaining<1000000000000),
  valid_until timestamptz NOT NULL
);
CREATE TABLE public.fulfillment_dispatch_v1 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id),
  order_item_id uuid NOT NULL UNIQUE REFERENCES public.order_items(id),
  payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id),
  provider_id uuid NOT NULL REFERENCES public.catalog_providers(id),
  mapping_id uuid NOT NULL REFERENCES public.product_provider_mappings(id),
  provider text NOT NULL,
  provider_product text NOT NULL,
  quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 100),
  cost numeric(18,2) NOT NULL CHECK(cost>0),
  currency text NOT NULL CHECK(currency='NGN'),
  external_reference text NOT NULL UNIQUE,
  provider_reference text,
  recipient_digest text NOT NULL,
  state text NOT NULL CHECK(state IN ('claimed','pending','review','completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider,provider_reference),
  UNIQUE(provider_id,provider_reference)
);
CREATE TABLE public.fulfillment_observations_v1 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_id uuid NOT NULL REFERENCES public.fulfillment_dispatch_v1(id),
  source text NOT NULL CHECK(source IN ('submission','lookup')),
  provider_reference text NOT NULL,
  external_reference text NOT NULL,
  provider_product text NOT NULL,
  quantity integer NOT NULL,
  delivered integer NOT NULL,
  cost_text text NOT NULL,
  currency text NOT NULL,
  provider_status text NOT NULL,
  disposition text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.supplier_capacity_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fulfillment_dispatch_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fulfillment_observations_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.supplier_capacity_v1,public.fulfillment_dispatch_v1,public.fulfillment_observations_v1 FROM PUBLIC,anon,authenticated,service_role;
-- Deliberately no INSERT or replenishment API for capacity under service_role.
GRANT SELECT ON public.supplier_capacity_v1,public.fulfillment_dispatch_v1,public.fulfillment_observations_v1 TO service_role;
GRANT USAGE ON SCHEMA private TO service_role;

CREATE FUNCTION private.claim_fulfillment_v1(p_order_id uuid,p_mapping_id uuid,p_expected_cost text)
RETURNS TABLE(dispatch_id uuid,provider text,provider_product text,external_reference text,
  quantity integer,cost text,currency text,recipient jsonb,region text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  o record; i record; p record; m record; cap record;
  d jsonb; f jsonb; k text; val text; keys text[]:=ARRAY[]::text[];
  v_id uuid:=gen_random_uuid(); v_cost numeric;
BEGIN
  IF p_order_id IS NULL OR p_mapping_id IS NULL OR p_expected_cost IS NULL
     OR p_expected_cost !~ '^(0|[1-9][0-9]{0,11})\.[0-9]{2}$' THEN RAISE EXCEPTION 'Invalid dispatch request.'; END IF;
  SELECT x.* INTO o FROM public.orders x WHERE x.id=p_order_id FOR UPDATE;
  IF NOT FOUND OR o.status<>'paid' OR o.currency<>'NGN' OR o.total<=0
     OR EXISTS(SELECT 1 FROM public.fulfillment_dispatch_v1 x WHERE x.order_id=p_order_id)
     OR EXISTS(SELECT 1 FROM public.fulfillment_requests x WHERE x.order_id=p_order_id) THEN
    RAISE EXCEPTION 'Order not dispatchable.';
  END IF;
  IF (SELECT count(*) FROM public.order_items x WHERE x.order_id=p_order_id)<>1
     OR (SELECT count(*) FROM public.payments x WHERE x.order_id=p_order_id)<>1 THEN RAISE EXCEPTION 'Order not dispatchable.'; END IF;
  SELECT x.* INTO i FROM public.order_items x WHERE x.order_id=p_order_id FOR SHARE;
  SELECT x.* INTO p FROM public.payments x WHERE x.order_id=p_order_id FOR UPDATE;
  IF i.product_snapshot->>'order_contract' IS DISTINCT FROM 'v1' OR i.subtotal<>o.total
     OR p.status<>'confirmed' OR p.provider<>'monnify' OR p.provider_reference IS NULL
     OR p.metadata->>'initialization_contract' IS DISTINCT FROM 'v1'
     OR p.metadata->>'merchant_reference' IS DISTINCT FROM ('CTP-'||p.id::text)
     OR p.amount<>o.total OR p.currency<>o.currency
     OR NOT EXISTS(SELECT 1 FROM public.transactions t WHERE t.order_id=o.id AND t.payment_id=p.id
       AND t.type='payment' AND t.status='confirmed' AND t.amount=o.total AND t.currency=o.currency
       AND t.reference='payment:'||p.id::text||':confirmed'
       AND t.metadata->>'provider_reference'=p.provider_reference)
     OR NOT EXISTS(SELECT 1 FROM public.payment_verification_observations_v1 v WHERE v.payment_id=p.id
       AND v.disposition='confirmed' AND v.transaction_reference=p.provider_reference
       AND v.merchant_reference=p.metadata->>'merchant_reference'
       AND v.provider_status='PAID' AND v.amount_text::numeric=o.total AND v.currency=o.currency)
     OR EXISTS(SELECT 1 FROM public.payment_verification_observations_v1 v WHERE v.payment_id=p.id AND v.disposition='review')
     OR EXISTS(SELECT 1 FROM public.payment_verification_inbox_v1 e WHERE e.merchant_reference=p.metadata->>'merchant_reference' AND e.state IN ('pending','review'))
     OR EXISTS(SELECT 1 FROM public.refunds r WHERE r.order_id=o.id AND r.status IN ('pending','processing','completed'))
     OR EXISTS(SELECT 1 FROM public.transactions t WHERE t.order_id=o.id AND
       (t.type<>'payment' OR t.reference<>'payment:'||p.id::text||':confirmed')) THEN
    RAISE EXCEPTION 'Verified payment required.';
  END IF;
  SELECT x.*,cp.slug AS provider_slug INTO m FROM public.product_provider_mappings x
    JOIN public.catalog_providers cp ON cp.id=x.provider_id JOIN public.products pr ON pr.id=x.product_id
    JOIN public.games g ON g.id=pr.game_id
    WHERE x.id=p_mapping_id AND x.product_id=i.product_id AND x.available AND cp.is_active
      AND pr.is_active AND g.is_active FOR SHARE OF x,cp,pr,g;
  IF NOT FOUND OR m.currency<>o.currency OR m.provider_cost<=0 OR m.provider_cost<>round(m.provider_cost,2)
     OR length(m.provider_product_id)>256 OR m.provider_product_id !~ '^[A-Za-z0-9_.|-]+$' OR m.provider_slug !~ '^[a-z0-9_-]{1,64}$' THEN
    RAISE EXCEPTION 'Supplier mapping unavailable.';
  END IF;
  v_cost:=m.provider_cost*i.quantity;
  IF v_cost<>p_expected_cost::numeric OR v_cost>=o.total THEN RAISE EXCEPTION 'Supplier cost mismatch.'; END IF;

  SELECT x.data INTO d FROM public.order_fulfillment_data x WHERE x.order_id=o.id FOR SHARE;
  IF NOT FOUND OR jsonb_typeof(d) IS DISTINCT FROM 'object'
     OR jsonb_typeof(m.fulfillment_fields) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid recipient mapping.'; END IF;
  IF jsonb_array_length(m.fulfillment_fields)>32 THEN RAISE EXCEPTION 'Invalid recipient mapping.'; END IF;
  IF m.region IS NOT NULL AND d->>'region' IS DISTINCT FROM m.region THEN RAISE EXCEPTION 'Region mismatch.'; END IF;
  FOR f IN SELECT value FROM jsonb_array_elements(m.fulfillment_fields) LOOP
    k:=f->>'key';
    IF jsonb_typeof(f) IS DISTINCT FROM 'object' OR jsonb_typeof(f->'key') IS DISTINCT FROM 'string'
       OR k !~ '^[A-Za-z][A-Za-z0-9_]{0,63}$' OR k IN ('constructor','prototype','region','productId','quantity','idempotencyKey')
       OR k=ANY(keys) OR COALESCE(f->>'type','') NOT IN ('text','number','select')
       OR jsonb_typeof(f->'required') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid recipient mapping.'; END IF;
    keys:=array_append(keys,k);
    val:=d->>k;
    IF f->>'type'='select' THEN
      IF jsonb_typeof(f->'options') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid recipient selection.'; END IF;
      IF jsonb_array_length(f->'options')=0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(f->'options') e WHERE jsonb_typeof(e)<>'string')
         OR (val IS NOT NULL AND val !~ '^[[:space:]]*$' AND NOT (f->'options' ? val)) THEN
        RAISE EXCEPTION 'Invalid recipient selection.';
      END IF;
    END IF;
    IF val IS NULL OR val ~ '^[[:space:]]*$' THEN
      IF (f->>'required')::boolean THEN RAISE EXCEPTION 'Missing recipient information.'; END IF;
    ELSIF f->>'type'='number' AND val !~ '^[0-9]{1,64}$' THEN RAISE EXCEPTION 'Invalid numeric identifier.'; END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM jsonb_each(d) e WHERE
       (NOT(e.key=ANY(keys)) AND e.key<>'region') OR jsonb_typeof(e.value)<>'string'
       OR octet_length(e.value#>>'{}')>1024 OR (e.value#>>'{}') ~ '[[:cntrl:]]')
     OR (d ? 'region' AND (d->>'region' ~ '^[[:space:]]*$' OR m.region IS NULL)) THEN
    RAISE EXCEPTION 'Unmapped recipient information.';
  END IF;

  -- One budget row serializes claims across orders. Never automatically release.
  SELECT x.* INTO cap FROM public.supplier_capacity_v1 x WHERE x.provider_id=m.provider_id FOR UPDATE;
  IF NOT FOUND OR cap.currency<>m.currency OR cap.valid_until<=clock_timestamp()
    OR cap.valid_until>clock_timestamp()+interval '5 minutes' OR cap.remaining<v_cost THEN
    RAISE EXCEPTION 'Supplier capacity unavailable.';
  END IF;
  UPDATE public.supplier_capacity_v1 x SET remaining=x.remaining-v_cost WHERE x.provider_id=m.provider_id;
  INSERT INTO public.fulfillment_dispatch_v1(id,order_id,order_item_id,payment_id,provider_id,mapping_id,
    provider,provider_product,quantity,cost,currency,external_reference,recipient_digest,state)
    VALUES(v_id,o.id,i.id,p.id,m.provider_id,m.id,m.provider_slug,m.provider_product_id,i.quantity,v_cost,m.currency,'CTF-'||v_id::text,encode(sha256(convert_to(d::text,'UTF8')),'hex'),'claimed');
  UPDATE public.orders x SET status='processing',updated_at=now() WHERE x.id=o.id;
  RETURN QUERY SELECT v_id,m.provider_slug,m.provider_product_id,'CTF-'||v_id::text,i.quantity,
    v_cost::numeric(18,2)::text,m.currency,d-'region',m.region;
END;
$$;

CREATE FUNCTION private.observe_fulfillment_v1(p_dispatch_id uuid,p_source text,p_reference text,
 p_external text,p_product text,p_quantity integer,p_delivered integer,p_cost text,p_currency text,p_status text,p_recipient jsonb,p_region text)
RETURNS TABLE(dispatch_state text,reason text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  d record; o record; p record; oid uuid; state_next text:='review'; why text;
BEGIN
  IF p_dispatch_id IS NULL OR p_source IS NULL OR p_source NOT IN ('submission','lookup')
    OR p_reference IS NULL OR length(p_reference)>256 OR p_reference !~ '^[A-Za-z0-9_.|-]+$'
    OR p_external IS NULL OR p_external !~ '^[A-Za-z0-9_.|-]{1,128}$'
    OR p_product IS NULL OR length(p_product)>256 OR p_product !~ '^[A-Za-z0-9_.|-]+$'
    OR p_quantity IS NULL OR p_quantity NOT BETWEEN 0 AND 100000
    OR p_delivered IS NULL OR p_delivered NOT BETWEEN 0 AND 100000
    OR p_cost IS NULL OR p_cost !~ '^(0|[1-9][0-9]{0,11})\.[0-9]{2}$'
    OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3,10}$'
    OR p_status IS NULL OR p_status !~ '^[a-z_]{1,40}$'
    OR p_recipient IS NULL OR jsonb_typeof(p_recipient) IS DISTINCT FROM 'object'
    OR p_recipient ? 'region' OR octet_length(p_recipient::text)>40000
    OR (p_region IS NOT NULL AND (length(p_region)>1024 OR p_region ~ '[[:cntrl:]]')) THEN RAISE EXCEPTION 'Invalid supplier observation.'; END IF;
  SELECT x.order_id INTO oid FROM public.fulfillment_dispatch_v1 x WHERE x.id=p_dispatch_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dispatch unavailable.'; END IF;
  SELECT x.* INTO o FROM public.orders x WHERE x.id=oid FOR UPDATE;
  SELECT x.* INTO d FROM public.fulfillment_dispatch_v1 x WHERE x.id=p_dispatch_id AND x.order_id=oid FOR UPDATE;
  SELECT x.* INTO p FROM public.payments x WHERE x.id=d.payment_id FOR UPDATE;
  -- A pending verification is retryable: do not finalize delivery or turn a
  -- transient review into an irreversible supplier exception.
  IF EXISTS(SELECT 1 FROM public.payment_verification_inbox_v1 e
      WHERE e.merchant_reference=p.metadata->>'merchant_reference' AND e.state='pending') THEN
    RAISE EXCEPTION 'Payment verification pending.';
  END IF;
  IF d.state='review' THEN why:='unresolved_review';
  ELSIF p_external<>d.external_reference OR p_product<>d.provider_product OR p_quantity<>d.quantity
      OR p_cost::numeric<>d.cost OR p_currency<>d.currency OR p_delivered>p_quantity
      OR encode(sha256(convert_to((p_recipient||CASE WHEN p_region IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('region',p_region) END)::text,'UTF8')),'hex')<>d.recipient_digest
      OR (d.provider_reference IS NOT NULL AND d.provider_reference<>p_reference)
      OR EXISTS(SELECT 1 FROM public.fulfillment_dispatch_v1 x WHERE (x.provider=d.provider OR x.provider_id=d.provider_id) AND x.provider_reference=p_reference AND x.id<>d.id)
      OR EXISTS(SELECT 1 FROM public.fulfillment_provider_orders x WHERE x.provider=d.provider AND x.provider_reference=p_reference)
      OR EXISTS(SELECT 1 FROM public.fulfillment_requests x WHERE x.provider=d.provider AND x.provider_reference=p_reference)
    THEN why:='supplier_identity_or_cost_mismatch';
  ELSIF p.status<>'confirmed' OR p.order_id<>o.id OR p.amount<>o.total OR p.currency<>o.currency
      OR p.metadata->>'initialization_contract' IS DISTINCT FROM 'v1'
      OR NOT EXISTS(SELECT 1 FROM public.transactions t WHERE t.order_id=o.id AND t.payment_id=p.id
        AND t.type='payment' AND t.status='confirmed' AND t.amount=o.total AND t.currency=o.currency
        AND t.reference='payment:'||p.id::text||':confirmed' AND t.metadata->>'provider_reference'=p.provider_reference)
      OR o.status NOT IN ('processing','completed')
      OR EXISTS(SELECT 1 FROM public.payment_verification_observations_v1 v WHERE v.payment_id=d.payment_id AND v.disposition='review')
      OR EXISTS(SELECT 1 FROM public.payment_verification_inbox_v1 e WHERE e.merchant_reference=p.metadata->>'merchant_reference' AND e.state='review')
      OR EXISTS(SELECT 1 FROM public.refunds r WHERE r.order_id=o.id AND r.status IN ('pending','processing','completed'))
     OR EXISTS(SELECT 1 FROM public.transactions t WHERE t.order_id=o.id AND (t.type<>'payment' OR t.reference<>'payment:'||p.id::text||':confirmed'))
    THEN why:='payment_or_order_changed';
  ELSIF p_source='lookup' AND p_status='completed' AND p_delivered=d.quantity
      AND (o.status='processing' OR (o.status='completed' AND d.state='completed'))
    THEN state_next:='completed'; why:='verified_full_delivery';
  ELSIF d.state='completed' THEN why:='conflicting_late_observation';
  ELSIF (p_status='pending' AND p_delivered=0) OR (p_source='submission' AND p_status='completed' AND p_delivered=d.quantity)
    THEN state_next:='pending'; why:='awaiting_verified_delivery';
  ELSE why:='supplier_outcome_requires_review';
  END IF;

  -- Bind only a consistent non-review reference. Unique index protects races.
  UPDATE public.fulfillment_dispatch_v1 x SET state=state_next,
    provider_reference=CASE WHEN state_next IN ('pending','completed') THEN p_reference ELSE x.provider_reference END,
    updated_at=now() WHERE x.id=d.id;
  INSERT INTO public.fulfillment_observations_v1(dispatch_id,source,provider_reference,external_reference,
    provider_product,quantity,delivered,cost_text,currency,provider_status,disposition,reason)
    VALUES(d.id,p_source,p_reference,p_external,p_product,p_quantity,p_delivered,p_cost,p_currency,p_status,state_next,why);
  IF state_next='completed' AND o.status='processing' THEN
    UPDATE public.orders x SET status='completed',updated_at=now() WHERE x.id=o.id;
  END IF;
  RETURN QUERY SELECT state_next,why;
END;
$$;

-- Restrict table mutation to fixed-search-path private functions. Public
-- wrappers are invoker-rights and executable only by the trusted service.
REVOKE ALL ON FUNCTION private.claim_fulfillment_v1(uuid,uuid,text),private.observe_fulfillment_v1(uuid,text,text,text,text,integer,integer,text,text,text,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.claim_fulfillment_v1(uuid,uuid,text),private.observe_fulfillment_v1(uuid,text,text,text,text,integer,integer,text,text,text,jsonb,text) TO service_role;

CREATE FUNCTION public.claim_fulfillment_v1(p_order_id uuid,p_mapping_id uuid,p_expected_cost text)
RETURNS TABLE(dispatch_id uuid,provider text,provider_product text,external_reference text,
  quantity integer,cost text,currency text,recipient jsonb,region text)
LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT * FROM private.claim_fulfillment_v1(p_order_id,p_mapping_id,p_expected_cost); $$;
CREATE FUNCTION public.observe_fulfillment_v1(p_dispatch_id uuid,p_source text,p_reference text,
 p_external text,p_product text,p_quantity integer,p_delivered integer,p_cost text,p_currency text,p_status text,p_recipient jsonb,p_region text)
RETURNS TABLE(dispatch_state text,reason text)
LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT * FROM private.observe_fulfillment_v1(p_dispatch_id,p_source,p_reference,p_external,p_product,p_quantity,p_delivered,p_cost,p_currency,p_status,p_recipient,p_region); $$;
REVOKE ALL ON FUNCTION public.claim_fulfillment_v1(uuid,uuid,text),public.observe_fulfillment_v1(uuid,text,text,text,text,integer,integer,text,text,text,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_fulfillment_v1(uuid,uuid,text),public.observe_fulfillment_v1(uuid,text,text,text,text,integer,integer,text,text,text,jsonb,text) TO service_role;
COMMIT;
