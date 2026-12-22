-- REVIEW CANDIDATE ONLY. Never apply to a deployed database.
-- Apply only after 001 in a disposable database.
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.create_order_v1(uuid,integer,jsonb,text)') IS NULL THEN
    RAISE EXCEPTION 'Order v1 contract missing.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i
    WHERE i.indexrelid = pg_catalog.to_regclass('public.payments_provider_reference_uidx')
      AND i.indisunique AND i.indisvalid AND i.indisready
      AND pg_catalog.pg_get_indexdef(i.indexrelid) =
        'CREATE UNIQUE INDEX payments_provider_reference_uidx ON public.payments USING btree (provider, provider_reference) WHERE (provider_reference IS NOT NULL)'
  ) THEN
    RAISE EXCEPTION 'Provider reference index missing or incompatible.';
  END IF;
END;
$$;

-- Defense in depth without rewriting or deduplicating historical payments.
CREATE UNIQUE INDEX payments_v1_one_attempt_per_order_uidx ON public.payments(order_id)
  WHERE metadata->>'initialization_contract' = 'v1';

-- Service-only, invoker rights. The authenticated identity is supplied by the
-- trusted backend after its getUser check, not directly by the customer.
CREATE FUNCTION public.claim_payment_v1(p_order_id uuid, p_user_id uuid)
RETURNS TABLE(payment_id uuid, disposition text, merchant_reference text,
  amount text, currency text, order_number text, provider_reference text, checkout_url text)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_order record;
  v_payment record;
  v_count bigint;
  v_id uuid;
  v_merchant text;
BEGIN
  IF p_order_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='CT011', MESSAGE='Order unavailable.';
  END IF;
  SELECT o.id,o.status,o.total,o.currency,o.order_number INTO v_order
  FROM public.orders o WHERE o.id=p_order_id AND o.user_id=p_user_id FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'pending' OR v_order.currency <> 'NGN'
    OR v_order.total <= 0 OR v_order.total > 999999999999.99::numeric THEN
    RAISE EXCEPTION USING ERRCODE='CT011', MESSAGE='Order unavailable.';
  END IF;

  -- Legacy orders or inconsistent order rows must not reach the provider.
  IF (SELECT count(*) FROM public.order_items i WHERE i.order_id=p_order_id) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.order_items i WHERE i.order_id=p_order_id
         AND i.product_snapshot->>'order_contract'='v1' AND i.subtotal=v_order.total)
     OR NOT EXISTS (SELECT 1 FROM public.order_fulfillment_data d WHERE d.order_id=p_order_id) THEN
    RAISE EXCEPTION USING ERRCODE='CT011', MESSAGE='Order unavailable.';
  END IF;

  SELECT count(*) INTO v_count FROM public.payments p WHERE p.order_id=p_order_id;
  IF v_count > 1 THEN
    RAISE EXCEPTION USING ERRCODE='CT012', MESSAGE='Payment requires reconciliation.';
  END IF;
  IF v_count = 1 THEN
    SELECT p.* INTO v_payment FROM public.payments p WHERE p.order_id=p_order_id FOR UPDATE;
    IF NOT FOUND OR v_payment.provider <> 'monnify' OR v_payment.status <> 'pending'
       OR v_payment.amount <> v_order.total OR v_payment.currency <> v_order.currency
       OR v_payment.metadata->>'initialization_contract' IS DISTINCT FROM 'v1'
       OR v_payment.metadata->>'merchant_reference' IS DISTINCT FROM ('CTP-' || v_payment.id::text) THEN
      RAISE EXCEPTION USING ERRCODE='CT012', MESSAGE='Payment requires reconciliation.';
    END IF;
    IF v_payment.metadata->>'initialization_state' = 'ready' AND v_payment.provider_reference IS NOT NULL
       AND v_payment.metadata->>'checkout_url' IS NOT NULL
       AND v_payment.metadata->>'checkout_expires_at' IS NOT NULL
       AND (v_payment.metadata->>'checkout_expires_at')::timestamptz > now() THEN
      RETURN QUERY SELECT v_payment.id,'ready'::text,v_payment.metadata->>'merchant_reference',
        v_payment.amount::text,v_payment.currency,v_order.order_number,v_payment.provider_reference,
        v_payment.metadata->>'checkout_url';
      RETURN;
    END IF;
    -- A committed claim may already have reached the provider. Never issue
    -- a new claim on retry, timeout, lost response, or expired checkout.
    RAISE EXCEPTION USING ERRCODE='CT012', MESSAGE='Payment requires reconciliation.';
  END IF;

  v_id := gen_random_uuid();
  v_merchant := 'CTP-' || v_id::text;
  INSERT INTO public.payments(id,order_id,provider,idempotency_key,amount,currency,status,metadata)
  VALUES(v_id,p_order_id,'monnify','ctu-v1:' || p_order_id::text,v_order.total,v_order.currency,'pending',
    jsonb_build_object('initialization_contract','v1','merchant_reference',v_merchant,'initialization_state','claimed'));
  RETURN QUERY SELECT v_id,'initialize'::text,v_merchant,v_order.total::text,v_order.currency,
    v_order.order_number,NULL::text,NULL::text;
END;
$$;

CREATE FUNCTION public.finalize_payment_v1(p_payment_id uuid, p_merchant_reference text,
  p_provider_reference text, p_checkout_url text)
RETURNS TABLE(payment_id uuid, provider_reference text, checkout_url text)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_order record;
  v_payment record;
  v_order_id uuid;
BEGIN
  IF p_payment_id IS NULL OR p_merchant_reference IS NULL
     OR p_merchant_reference <> 'CTP-' || p_payment_id::text
     OR p_provider_reference IS NULL OR length(p_provider_reference) NOT BETWEEN 1 AND 256
     OR p_provider_reference !~ '^[A-Za-z0-9_|-]+$'
     OR p_checkout_url IS NULL OR length(p_checkout_url) > 2048
     OR p_checkout_url !~ '^https://(sandbox\.sdk|sdk)\.monnify\.com/checkout/[^[:space:][:cntrl:]]+$'
     OR p_checkout_url NOT IN (
       'https://sandbox.sdk.monnify.com/checkout/' || p_provider_reference,
       'https://sandbox.sdk.monnify.com/checkout/' || replace(p_provider_reference,'|','%7C'),
       'https://sdk.monnify.com/checkout/' || p_provider_reference,
       'https://sdk.monnify.com/checkout/' || replace(p_provider_reference,'|','%7C')
     ) THEN
    RAISE EXCEPTION USING ERRCODE='CT013', MESSAGE='Invalid initialization response.';
  END IF;
  SELECT p.order_id INTO v_order_id FROM public.payments p WHERE p.id=p_payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='CT012', MESSAGE='Payment requires reconciliation.'; END IF;
  -- Same lock order as claim: order then payment.
  SELECT o.id,o.status,o.total,o.currency INTO v_order FROM public.orders o WHERE o.id=v_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='CT012', MESSAGE='Payment requires reconciliation.'; END IF;
  SELECT p.* INTO v_payment FROM public.payments p WHERE p.id=p_payment_id AND p.order_id=v_order.id FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'pending' OR v_payment.status <> 'pending'
     OR v_payment.provider <> 'monnify' OR v_payment.amount <> v_order.total OR v_payment.currency <> v_order.currency
     OR v_payment.metadata->>'initialization_contract' IS DISTINCT FROM 'v1'
     OR v_payment.metadata->>'merchant_reference' IS DISTINCT FROM p_merchant_reference THEN
    RAISE EXCEPTION USING ERRCODE='CT012', MESSAGE='Payment requires reconciliation.';
  END IF;
  IF v_payment.metadata->>'initialization_state' = 'ready' THEN
    IF v_payment.provider_reference IS DISTINCT FROM p_provider_reference
       OR v_payment.metadata->>'checkout_url' IS DISTINCT FROM p_checkout_url
       OR v_payment.metadata->>'checkout_expires_at' IS NULL
       OR (v_payment.metadata->>'checkout_expires_at')::timestamptz <= now() THEN
      RAISE EXCEPTION USING ERRCODE='CT012', MESSAGE='Payment requires reconciliation.';
    END IF;
    RETURN QUERY SELECT v_payment.id,v_payment.provider_reference,v_payment.metadata->>'checkout_url';
    RETURN;
  END IF;
  IF v_payment.metadata->>'initialization_state' IS DISTINCT FROM 'claimed' OR v_payment.provider_reference IS NOT NULL
     OR v_payment.created_at + interval '40 minutes' <= now() THEN
    RAISE EXCEPTION USING ERRCODE='CT012', MESSAGE='Payment requires reconciliation.';
  END IF;
  UPDATE public.payments p SET provider_reference=p_provider_reference,
    metadata=p.metadata || jsonb_build_object('initialization_state','ready',
      'checkout_url',p_checkout_url,'checkout_expires_at',v_payment.created_at + interval '40 minutes'),
    updated_at=now() WHERE p.id=p_payment_id;
  RETURN QUERY SELECT p_payment_id,p_provider_reference,p_checkout_url;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_payment_v1(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.finalize_payment_v1(uuid,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_payment_v1(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_payment_v1(uuid,text,text,text) TO service_role;

-- Disable legacy initialization for every application role at cutover.
REVOKE EXECUTE ON FUNCTION public.initialize_payment_atomic(uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.finalize_payment_initialization(uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
