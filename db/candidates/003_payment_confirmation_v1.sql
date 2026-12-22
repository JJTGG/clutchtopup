-- REVIEW CANDIDATE ONLY. Apply after 001/002 on an isolated database.
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.claim_payment_v1(uuid,uuid)') IS NULL OR
     NOT EXISTS (SELECT 1 FROM pg_catalog.pg_index i
       WHERE i.indexrelid=pg_catalog.to_regclass('public.transactions_reference_key')
         AND i.indisunique AND i.indisvalid AND i.indisready
         AND pg_catalog.pg_get_indexdef(i.indexrelid)=
           'CREATE UNIQUE INDEX transactions_reference_key ON public.transactions USING btree (reference)') THEN
    RAISE EXCEPTION 'Payment confirmation prerequisites missing.';
  END IF;
END;
$$;

-- Minimized durable inbox. No raw payload, email, bank details or signature.
CREATE TABLE public.payment_verification_inbox_v1 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK(source IN ('webhook','reconciliation')),
  dedupe_key text NOT NULL UNIQUE CHECK(dedupe_key ~ '^[a-f0-9]{64}$'),
  transaction_reference text NOT NULL CHECK(length(transaction_reference) BETWEEN 1 AND 256),
  merchant_reference text NOT NULL CHECK(length(merchant_reference) BETWEEN 1 AND 128),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','confirmed','review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.payment_verification_observations_v1 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inbox_id uuid NOT NULL REFERENCES public.payment_verification_inbox_v1(id),
  payment_id uuid REFERENCES public.payments(id),
  transaction_reference text NOT NULL,
  merchant_reference text NOT NULL,
  provider_status text NOT NULL,
  amount_text text NOT NULL,
  currency text NOT NULL,
  disposition text NOT NULL CHECK(disposition IN ('pending','confirmed','review')),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_verification_pending_v1_idx ON public.payment_verification_inbox_v1(created_at) WHERE state='pending';
CREATE INDEX payment_verification_review_v1_idx ON public.payment_verification_observations_v1(payment_id) WHERE disposition='review';
ALTER TABLE public.payment_verification_inbox_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_verification_observations_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_verification_inbox_v1,public.payment_verification_observations_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.payment_verification_inbox_v1 TO service_role;
GRANT SELECT,INSERT ON public.payment_verification_observations_v1 TO service_role;

CREATE FUNCTION public.enqueue_payment_verification_v1(p_source text,p_digest text,p_transaction_reference text,p_merchant_reference text)
RETURNS TABLE(event_id uuid,event_state text)
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE v_event record; v_order_id uuid; v_payment_id uuid;
BEGIN
  IF p_source IS NULL OR p_source NOT IN ('webhook','reconciliation')
     OR p_digest IS NULL OR p_digest !~ '^[a-f0-9]{64}$'
     OR p_transaction_reference IS NULL OR length(p_transaction_reference) NOT BETWEEN 1 AND 256
     OR p_transaction_reference !~ '^[A-Za-z0-9_|-]+$'
     OR p_merchant_reference IS NULL OR length(p_merchant_reference) NOT BETWEEN 1 AND 128
     OR p_merchant_reference !~ '^[A-Za-z0-9_.|-]+$' THEN
    RAISE EXCEPTION 'Invalid verification event.';
  END IF;
  -- A known merchant's verification inbox must serialize with payment and dispatch.
  IF p_merchant_reference ~ '^CTP-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN
    SELECT p.id,p.order_id INTO v_payment_id,v_order_id FROM public.payments p
      WHERE p.id=substring(p_merchant_reference from 5)::uuid AND p.provider='monnify'
        AND p.metadata->>'initialization_contract'='v1' AND p.metadata->>'merchant_reference'=p_merchant_reference;
    IF FOUND THEN
      PERFORM 1 FROM public.orders o WHERE o.id=v_order_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Verification order unavailable.'; END IF;
      PERFORM 1 FROM public.payments p WHERE p.id=v_payment_id AND p.order_id=v_order_id
        AND p.provider='monnify' AND p.metadata->>'initialization_contract'='v1'
        AND p.metadata->>'merchant_reference'=p_merchant_reference FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Verification payment changed.'; END IF;
    END IF;
  END IF;
  INSERT INTO public.payment_verification_inbox_v1(source,dedupe_key,transaction_reference,merchant_reference)
    VALUES(p_source,p_digest,p_transaction_reference,p_merchant_reference)
    ON CONFLICT(dedupe_key) DO NOTHING;
  SELECT e.* INTO v_event FROM public.payment_verification_inbox_v1 e WHERE e.dedupe_key=p_digest;
  IF NOT FOUND OR v_event.source<>p_source OR v_event.transaction_reference<>p_transaction_reference
     OR v_event.merchant_reference<>p_merchant_reference THEN
    RAISE EXCEPTION 'Verification event conflict.';
  END IF;
  RETURN QUERY SELECT v_event.id,v_event.state;
END;
$$;

CREATE FUNCTION public.reconcile_payment_v1(p_event_id uuid,p_transaction_reference text,
  p_merchant_reference text,p_status text,p_amount text,p_currency text)
RETURNS TABLE(event_state text,reason text)
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE
  v_event record;
  v_payment record;
  v_order record;
  v_payment_id uuid;
  v_order_id uuid;
  v_expected_merchant text;
  v_expected_reference text;
  v_reason text;
  v_state text := 'review';
  v_amount numeric;
BEGIN
  IF p_event_id IS NULL OR p_transaction_reference IS NULL OR length(p_transaction_reference) NOT BETWEEN 1 AND 256
     OR p_transaction_reference !~ '^[A-Za-z0-9_|-]+$'
     OR p_merchant_reference IS NULL OR length(p_merchant_reference) NOT BETWEEN 1 AND 128
     OR p_merchant_reference !~ '^[A-Za-z0-9_.|-]+$'
     OR p_status IS NULL OR p_status !~ '^[A-Z_]{1,40}$'
     OR p_amount IS NULL OR p_amount !~ '^(0|[1-9][0-9]{0,15})\.[0-9]{2}$'
     OR p_currency IS NULL OR p_currency !~ '^[A-Z]{3,10}$' THEN
    RAISE EXCEPTION 'Invalid verification observation.';
  END IF;
  v_amount:=p_amount::numeric;
  -- Resolve from the durable inbox identity, never from a possibly mismatched provider response.
  SELECT e.merchant_reference,e.transaction_reference INTO v_expected_merchant,v_expected_reference
    FROM public.payment_verification_inbox_v1 e WHERE e.id=p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Verification event unavailable.'; END IF;
  IF v_expected_merchant ~ '^CTP-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN
    SELECT p.id,p.order_id INTO v_payment_id,v_order_id FROM public.payments p
      WHERE p.id=substring(v_expected_merchant from 5)::uuid AND p.provider='monnify'
        AND p.metadata->>'initialization_contract'='v1' AND p.metadata->>'merchant_reference'=v_expected_merchant;
    IF FOUND THEN
      SELECT o.* INTO v_order FROM public.orders o WHERE o.id=v_order_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Verification order unavailable.'; END IF;
      SELECT p.* INTO v_payment FROM public.payments p WHERE p.id=v_payment_id AND p.order_id=v_order_id FOR UPDATE;
      IF NOT FOUND OR v_payment.provider<>'monnify'
         OR v_payment.metadata->>'initialization_contract' IS DISTINCT FROM 'v1'
         OR v_payment.metadata->>'merchant_reference' IS DISTINCT FROM v_expected_merchant THEN
        RAISE EXCEPTION 'Verification payment changed.';
      END IF;
    END IF;
  END IF;
  -- Consistent lock order: order, payment, inbox. Re-read the event after waiting.
  SELECT e.* INTO v_event FROM public.payment_verification_inbox_v1 e WHERE e.id=p_event_id FOR UPDATE;
  IF NOT FOUND OR v_event.merchant_reference IS DISTINCT FROM v_expected_merchant
     OR v_event.transaction_reference IS DISTINCT FROM v_expected_reference THEN
    RAISE EXCEPTION 'Verification event changed.';
  END IF;
  IF v_event.state<>'pending' THEN
    RETURN QUERY SELECT v_event.state,'already_recorded'::text;
    RETURN;
  END IF;

  IF p_transaction_reference<>v_event.transaction_reference OR p_merchant_reference<>v_event.merchant_reference THEN
    v_reason:='provider_identity_mismatch';
  ELSIF p_merchant_reference !~ '^CTP-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN
    v_reason:='unmatched_merchant_reference';
  ELSE
    IF v_payment_id IS NULL THEN
      v_reason:='unmatched_payment';
    ELSE
      IF v_payment.provider_reference IS NOT NULL AND v_payment.provider_reference<>p_transaction_reference THEN
        v_reason:='conflicting_provider_reference';
      ELSIF EXISTS (SELECT 1 FROM public.payments p WHERE p.provider='monnify'
         AND p.provider_reference=p_transaction_reference AND p.id<>v_payment_id) THEN
        v_reason:='reference_owned_by_other_payment';
      ELSIF p_status='PENDING' AND v_payment.status='pending' AND v_order.status='pending' THEN
        v_state:='pending'; v_reason:='provider_pending';
      ELSIF p_status<>'PAID' THEN
        v_reason:='provider_status_requires_review';
      ELSIF v_amount<>v_payment.amount OR p_currency<>v_payment.currency
         OR v_payment.currency<>'NGN' OR v_payment.amount<>v_order.total OR v_payment.currency<>v_order.currency THEN
        v_reason:='amount_or_currency_mismatch';
      ELSIF v_payment.status='confirmed' AND v_payment.provider_reference=p_transaction_reference
        AND v_order.status IN ('paid','processing','completed')
        AND EXISTS (SELECT 1 FROM public.transactions t WHERE t.reference='payment:'||v_payment_id::text||':confirmed'
          AND t.payment_id=v_payment_id AND t.order_id=v_order_id AND t.type='payment' AND t.status='confirmed'
          AND t.amount=v_amount AND t.currency=p_currency) THEN
        v_state:='confirmed';v_reason:='already_confirmed';
      ELSIF v_payment.status<>'pending' OR v_order.status<>'pending'
        OR COALESCE(v_payment.metadata->>'initialization_state','') NOT IN ('claimed','ready')
        OR EXISTS (SELECT 1 FROM public.transactions t WHERE t.reference='payment:'||v_payment_id::text||':confirmed')
        OR EXISTS (SELECT 1 FROM public.transactions t WHERE t.order_id=v_order_id AND t.type='payment' AND t.status='confirmed') THEN
        v_reason:='late_or_inconsistent_settlement';
      ELSIF EXISTS (SELECT 1 FROM public.refunds r WHERE r.order_id=v_order_id AND r.status IN ('pending','processing','completed')) THEN
        v_reason:='refund_requires_review';
      ELSIF EXISTS (SELECT 1 FROM public.payment_verification_observations_v1 vo
          WHERE vo.payment_id=v_payment_id AND vo.disposition='review')
        OR EXISTS (SELECT 1 FROM public.payment_verification_inbox_v1 e
          WHERE e.merchant_reference=p_merchant_reference AND e.state='review') THEN
        v_reason:='unresolved_prior_review';
      ELSE
        -- Unique provider reference protects cross-order races. A conflict
        -- rolls back the entire observation; retry routes it to review.
        UPDATE public.payments p SET provider_reference=p_transaction_reference,status='confirmed',
          updated_at=now() WHERE p.id=v_payment_id;
        INSERT INTO public.transactions(order_id,payment_id,type,status,amount,currency,reference,metadata)
          VALUES(v_order_id,v_payment_id,'payment','confirmed',v_amount,p_currency,
            'payment:'||v_payment_id::text||':confirmed',
            jsonb_build_object('provider','monnify','provider_reference',p_transaction_reference));
        UPDATE public.orders o SET status='paid',updated_at=now() WHERE o.id=v_order_id;
        v_state:='confirmed';v_reason:='exact_payment_confirmed';
      END IF;
    END IF;
  END IF;

  INSERT INTO public.payment_verification_observations_v1(inbox_id,payment_id,transaction_reference,merchant_reference,
    provider_status,amount_text,currency,disposition,reason)
    VALUES(p_event_id,v_payment_id,p_transaction_reference,p_merchant_reference,p_status,p_amount,p_currency,v_state,v_reason);
  UPDATE public.payment_verification_inbox_v1 e SET state=v_state,updated_at=now() WHERE e.id=p_event_id;
  RETURN QUERY SELECT v_state,v_reason;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_payment_verification_v1(text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.reconcile_payment_v1(uuid,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_payment_verification_v1(text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.reconcile_payment_v1(uuid,text,text,text,text,text) TO service_role;
REVOKE EXECUTE ON FUNCTION public.confirm_payment_atomic(uuid,text,numeric,text) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
