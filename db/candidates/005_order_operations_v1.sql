-- REVIEW CANDIDATE ONLY. Apply 001–005 only on a disposable database.
BEGIN;
DO $$
BEGIN
  IF to_regprocedure('public.observe_fulfillment_v1(uuid,text,text,text,text,integer,integer,text,text,text,jsonb,text)') IS NULL
     OR to_regprocedure('private.is_admin()') IS NULL THEN
    RAISE EXCEPTION 'Order operations prerequisites missing.';
  END IF;
END;
$$;

-- Existing table-level grants plus admin RLS could bypass the state machines.
-- Customer/admin applications use narrow projections only; service permissions
-- and existing service RPCs are unchanged. Coordinate application cutover.
REVOKE ALL ON public.orders,public.order_items,public.order_fulfillment_data,public.payments,
 public.transactions,public.refunds,public.fulfillment_requests,public.fulfillment_provider_orders FROM PUBLIC,anon,authenticated;

CREATE INDEX orders_v1_customer_history_idx ON public.orders(user_id,created_at DESC,id DESC);
CREATE INDEX payment_observations_v1_payment_idx ON public.payment_verification_observations_v1(payment_id,created_at DESC,id DESC);
CREATE INDEX payment_inbox_v1_merchant_idx ON public.payment_verification_inbox_v1(merchant_reference,state);
CREATE INDEX fulfillment_observations_v1_dispatch_idx ON public.fulfillment_observations_v1(dispatch_id,created_at DESC,id DESC);

-- Private helper: callable only by migration owner; no arbitrary order access.
CREATE FUNCTION private.order_state_v1(p_order_id uuid)
RETURNS TABLE(payment_state text,delivery_state text,review_required boolean,can_pay boolean)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=''
AS $$
DECLARE o record; p public.payments%ROWTYPE; d public.fulfillment_dispatch_v1%ROWTYPE; n bigint; ps text:='review'; ds text:='waiting';
BEGIN
  SELECT x.* INTO o FROM public.orders x WHERE x.id=p_order_id;
  IF NOT FOUND THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.order_items i WHERE i.order_id=o.id)<>1
    OR NOT EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id AND i.product_snapshot->>'order_contract'='v1' AND i.subtotal=o.total) THEN
    RETURN QUERY SELECT 'legacy'::text,'legacy'::text,true,false; RETURN;
  END IF;
  IF o.currency<>'NGN' OR o.total<=0 OR o.total>999999999999.99
     OR EXISTS(SELECT 1 FROM public.refunds r WHERE r.order_id=o.id AND r.status IN ('pending','processing','completed')) THEN
    RETURN QUERY SELECT 'review'::text,'review'::text,true,false; RETURN;
  END IF;
  SELECT count(*) INTO n FROM public.payments x WHERE x.order_id=o.id;
  IF n=0 AND o.status='pending' AND NOT EXISTS(SELECT 1 FROM public.transactions t WHERE t.order_id=o.id) THEN
    ps:='unstarted';
  ELSIF n=1 THEN
    SELECT x.* INTO p FROM public.payments x WHERE x.order_id=o.id;
    IF p.provider='monnify' AND p.metadata->>'initialization_contract'='v1'
       AND p.metadata->>'merchant_reference'='CTP-'||p.id::text AND p.amount=o.total AND p.currency=o.currency
       AND NOT EXISTS(SELECT 1 FROM public.payment_verification_observations_v1 v WHERE v.payment_id=p.id AND v.disposition='review')
       AND NOT EXISTS(SELECT 1 FROM public.payment_verification_inbox_v1 v WHERE v.merchant_reference=p.metadata->>'merchant_reference' AND v.state='review')
       AND NOT EXISTS(SELECT 1 FROM public.transactions t WHERE t.order_id=o.id AND
          (t.type<>'payment' OR t.reference<>'payment:'||p.id::text||':confirmed')) THEN
      IF p.status='confirmed' AND o.status IN ('paid','processing','completed') AND p.provider_reference IS NOT NULL
         AND NOT EXISTS(SELECT 1 FROM public.payment_verification_inbox_v1 v WHERE v.merchant_reference=p.metadata->>'merchant_reference' AND v.state='pending')
         AND EXISTS(SELECT 1 FROM public.transactions t WHERE t.payment_id=p.id AND t.order_id=o.id AND t.type='payment'
           AND t.status='confirmed' AND t.amount=o.total AND t.currency=o.currency AND t.reference='payment:'||p.id::text||':confirmed'
           AND t.metadata->>'provider_reference'=p.provider_reference)
         AND EXISTS(SELECT 1 FROM public.payment_verification_observations_v1 v WHERE v.payment_id=p.id
           AND v.disposition='confirmed' AND v.provider_status='PAID' AND v.amount_text::numeric=o.total AND v.currency=o.currency
           AND v.transaction_reference=p.provider_reference AND v.merchant_reference=p.metadata->>'merchant_reference') THEN
        ps:='confirmed';
      ELSIF p.status='pending' AND o.status='pending' AND NOT EXISTS(SELECT 1 FROM public.transactions t WHERE t.order_id=o.id) THEN
        ps:='verification_pending';
        IF p.metadata->>'initialization_state'='ready' AND p.provider_reference IS NOT NULL
          AND p.metadata->>'checkout_url' IS NOT NULL AND p.metadata->>'checkout_expires_at' IS NOT NULL
          AND NOT EXISTS(SELECT 1 FROM public.payment_verification_inbox_v1 v WHERE v.merchant_reference=p.metadata->>'merchant_reference') THEN
          BEGIN
            IF (p.metadata->>'checkout_expires_at')::timestamptz>now() THEN ps:='checkout_ready'; END IF;
          EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN ps:='review';
          END;
        END IF;
      END IF;
    END IF;
  END IF;
  SELECT x.* INTO d FROM public.fulfillment_dispatch_v1 x WHERE x.order_id=o.id;
  IF FOUND THEN
    IF ps<>'confirmed' OR d.payment_id IS DISTINCT FROM p.id OR d.state='review' THEN ds:='review';
    ELSIF d.state='completed' AND o.status='completed' AND EXISTS(
      SELECT 1 FROM public.fulfillment_observations_v1 v WHERE v.dispatch_id=d.id AND v.source='lookup'
       AND v.disposition='completed' AND v.reason='verified_full_delivery' AND v.provider_reference=d.provider_reference
       AND v.external_reference=d.external_reference AND v.provider_product=d.provider_product AND v.quantity=d.quantity
       AND v.delivered=d.quantity AND v.cost_text::numeric=d.cost AND v.currency=d.currency
    ) THEN ds:='delivered';
    ELSIF d.state IN ('claimed','pending') AND o.status='processing' THEN ds:='processing';
    ELSE ds:='review';
    END IF;
  ELSIF EXISTS(SELECT 1 FROM public.fulfillment_requests r WHERE r.order_id=o.id) OR o.status IN ('processing','completed') THEN
    ds:='review';
  ELSIF ps='confirmed' AND o.status='paid' THEN ds:='not_started';
  END IF;
  -- Any legacy/contradictory delivery blocks checkout too.
  RETURN QUERY SELECT ps,ds,ps='review' OR ds='review' OR o.status IN ('cancelled','failed'),
     o.status='pending' AND ps IN ('unstarted','checkout_ready') AND ds='waiting';
END;
$$;
REVOKE ALL ON FUNCTION private.order_state_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Keep the original implementation private; the public service RPC now
-- rejects checkout replays after review or verification has started.
ALTER FUNCTION public.claim_payment_v1(uuid,uuid) SET SCHEMA private;
ALTER FUNCTION private.claim_payment_v1(uuid,uuid) RENAME TO claim_payment_before_operations_v1;
REVOKE ALL ON FUNCTION private.claim_payment_before_operations_v1(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.claim_payment_guarded_v1(p_order_id uuid,p_user_id uuid)
RETURNS TABLE(payment_id uuid,disposition text,merchant_reference text,amount text,currency text,
  order_number text,provider_reference text,checkout_url text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  PERFORM 1 FROM public.orders o WHERE o.id=p_order_id AND o.user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='CT011',MESSAGE='Order unavailable.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM private.order_state_v1(p_order_id) s WHERE s.can_pay AND NOT s.review_required) THEN
    RAISE EXCEPTION USING ERRCODE='CT012',MESSAGE='Payment requires reconciliation.';
  END IF;
  RETURN QUERY SELECT * FROM private.claim_payment_before_operations_v1(p_order_id,p_user_id);
END;
$$;
CREATE FUNCTION public.claim_payment_v1(p_order_id uuid,p_user_id uuid)
RETURNS TABLE(payment_id uuid,disposition text,merchant_reference text,amount text,currency text,
  order_number text,provider_reference text,checkout_url text)
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT * FROM private.claim_payment_guarded_v1(p_order_id,p_user_id); $$;
REVOKE ALL ON FUNCTION public.claim_payment_v1(uuid,uuid),private.claim_payment_guarded_v1(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_payment_v1(uuid,uuid),private.claim_payment_guarded_v1(uuid,uuid) TO service_role;

-- The initial provider request is outside the SQL transaction. If verification
-- or review arrives before its response, do not publish the checkout URL.
ALTER FUNCTION public.finalize_payment_v1(uuid,text,text,text) SET SCHEMA private;
ALTER FUNCTION private.finalize_payment_v1(uuid,text,text,text) RENAME TO finalize_payment_before_operations_v1;
REVOKE ALL ON FUNCTION private.finalize_payment_before_operations_v1(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.finalize_payment_guarded_v1(p_payment_id uuid,p_merchant_reference text,p_provider_reference text,p_checkout_url text)
RETURNS TABLE(payment_id uuid,provider_reference text,checkout_url text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE oid uuid;
BEGIN
  SELECT p.order_id INTO oid FROM public.payments p WHERE p.id=p_payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='CT012',MESSAGE='Payment requires reconciliation.'; END IF;
  PERFORM 1 FROM public.orders o WHERE o.id=oid FOR UPDATE;
  PERFORM 1 FROM public.payments p WHERE p.id=p_payment_id AND p.order_id=oid FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM private.order_state_v1(oid) s
     WHERE s.payment_state IN ('verification_pending','checkout_ready') AND NOT s.review_required AND s.delivery_state='waiting')
     OR EXISTS(SELECT 1 FROM public.payment_verification_inbox_v1 e WHERE e.merchant_reference=p_merchant_reference) THEN
    RAISE EXCEPTION USING ERRCODE='CT012',MESSAGE='Payment requires reconciliation.';
  END IF;
  RETURN QUERY SELECT * FROM private.finalize_payment_before_operations_v1(p_payment_id,p_merchant_reference,p_provider_reference,p_checkout_url);
END;
$$;
CREATE FUNCTION public.finalize_payment_v1(p_payment_id uuid,p_merchant_reference text,p_provider_reference text,p_checkout_url text)
RETURNS TABLE(payment_id uuid,provider_reference text,checkout_url text)
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT * FROM private.finalize_payment_guarded_v1(p_payment_id,p_merchant_reference,p_provider_reference,p_checkout_url); $$;
REVOKE ALL ON FUNCTION public.finalize_payment_v1(uuid,text,text,text),private.finalize_payment_guarded_v1(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.finalize_payment_v1(uuid,text,text,text),private.finalize_payment_guarded_v1(uuid,text,text,text) TO service_role;

CREATE FUNCTION private.customer_orders_v1(p_before_at timestamptz,p_before_id uuid)
RETURNS TABLE(id uuid,order_number text,created_at timestamptz,currency text,total text,
  payment_state text,delivery_state text,review_required boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT o.id,o.order_number,o.created_at,o.currency,o.total::text,s.payment_state,s.delivery_state,s.review_required
 FROM (SELECT x.* FROM public.orders x WHERE x.user_id=auth.uid() AND auth.jwt()->'is_anonymous'='false'::jsonb
   AND ((p_before_at IS NULL AND p_before_id IS NULL) OR
        (p_before_at IS NOT NULL AND p_before_id IS NOT NULL AND (x.created_at,x.id)<(p_before_at,p_before_id)))
   ORDER BY x.created_at DESC,x.id DESC LIMIT 26) o
 CROSS JOIN LATERAL private.order_state_v1(o.id) s
 ORDER BY o.created_at DESC,o.id DESC;
$$;

CREATE FUNCTION private.customer_order_v1(p_order_number text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT jsonb_build_object('id',o.id,'order_number',o.order_number,'created_at',o.created_at,
   'currency',o.currency,'total',o.total::text,'payment_state',s.payment_state,'delivery_state',s.delivery_state,
   'review_required',s.review_required,'can_pay',s.can_pay,
   'items',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',i.id,'name',i.product_name,'quantity',i.quantity,
      'subtotal',i.subtotal::text) ORDER BY i.id) FROM (SELECT * FROM public.order_items WHERE order_id=o.id ORDER BY id LIMIT 101) i),'[]'::jsonb),
   'transactions',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',t.id,'type',t.type,'status',t.status,
      'amount',t.amount::text,'currency',t.currency,'created_at',t.created_at) ORDER BY t.created_at DESC,t.id DESC)
      FROM (SELECT * FROM public.transactions WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 51) t),'[]'::jsonb))
 FROM public.orders o CROSS JOIN LATERAL private.order_state_v1(o.id) s
 WHERE o.user_id=auth.uid() AND auth.jwt()->'is_anonymous'='false'::jsonb AND o.order_number=p_order_number AND length(p_order_number) BETWEEN 1 AND 100;
$$;

-- Cases are observations/work items, never authority to move money or deliver.
CREATE VIEW private.operations_cases_v1 AS
 SELECT 'payment_event'::text AS kind,e.id AS case_id,e.state,e.updated_at,
   (SELECT p.order_id FROM public.payments p WHERE p.metadata->>'initialization_contract'='v1'
      AND p.metadata->>'merchant_reference'=e.merchant_reference LIMIT 1) AS order_id,
   e.transaction_reference AS provider_reference,
   COALESCE((SELECT v.reason FROM public.payment_verification_observations_v1 v WHERE v.inbox_id=e.id
       ORDER BY v.created_at DESC,v.id DESC LIMIT 1),'awaiting_verification') AS reason
 FROM public.payment_verification_inbox_v1 e WHERE e.state IN ('pending','review')
 UNION ALL
 SELECT 'payment_claim',p.id,p.metadata->>'initialization_state',p.updated_at,p.order_id,p.provider_reference,
   'payment_initialization_unresolved' FROM public.payments p WHERE p.status='pending'
   AND p.metadata->>'initialization_contract'='v1' AND p.metadata->>'initialization_state' IN ('claimed','ready')
 UNION ALL
 SELECT 'dispatch',d.id,d.state,d.updated_at,d.order_id,d.provider_reference,
   COALESCE((SELECT v.reason FROM public.fulfillment_observations_v1 v WHERE v.dispatch_id=d.id
     ORDER BY v.created_at DESC,v.id DESC LIMIT 1),'awaiting_supplier_lookup')
 FROM public.fulfillment_dispatch_v1 d WHERE d.state IN ('claimed','pending','review')
 UNION ALL
 SELECT 'paid_order',o.id,'waiting',o.updated_at,o.id,NULL::text,'awaiting_dispatch'
 FROM public.orders o WHERE o.status='paid' AND NOT EXISTS(SELECT 1 FROM public.fulfillment_dispatch_v1 d WHERE d.order_id=o.id)
 AND EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id AND i.product_snapshot->>'order_contract'='v1');
REVOKE ALL ON private.operations_cases_v1 FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE public.operation_acknowledgements_v1 (
 kind text NOT NULL CHECK(kind IN ('payment_event','payment_claim','dispatch','paid_order')),
 case_id uuid NOT NULL,
 observed_state text NOT NULL,
 observed_at timestamptz NOT NULL,
 actor_id uuid NOT NULL REFERENCES auth.users(id),
 acknowledged_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(kind,case_id,observed_state,observed_at)
);
ALTER TABLE public.operation_acknowledgements_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.operation_acknowledgements_v1 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.operations_queue_v1(p_kind text,p_before_at timestamptz,p_before_id uuid)
RETURNS TABLE(case_id uuid,state text,updated_at timestamptz,order_number text,provider_reference text,reason text,acknowledged boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.jwt()->'is_anonymous' IS DISTINCT FROM 'false'::jsonb OR NOT COALESCE(private.is_admin(),false) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access required.';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('payment_event','payment_claim','dispatch','paid_order')
     OR (p_before_at IS NULL)<>(p_before_id IS NULL) THEN RAISE EXCEPTION 'Invalid queue request.'; END IF;
  RETURN QUERY SELECT c.case_id,c.state,c.updated_at,o.order_number,c.provider_reference,c.reason,
     EXISTS(SELECT 1 FROM public.operation_acknowledgements_v1 a WHERE a.kind=c.kind AND a.case_id=c.case_id
     AND a.observed_state=c.state AND a.observed_at=c.updated_at)
  FROM private.operations_cases_v1 c LEFT JOIN public.orders o ON o.id=c.order_id
  WHERE c.kind=p_kind AND (p_before_at IS NULL OR (c.updated_at,c.case_id)<(p_before_at,p_before_id))
  ORDER BY c.updated_at DESC,c.case_id DESC LIMIT 26;
END;
$$;

CREATE FUNCTION private.acknowledge_operation_v1(p_kind text,p_case_id uuid,p_state text,p_observed_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
  IF actor IS NULL OR auth.jwt()->'is_anonymous' IS DISTINCT FROM 'false'::jsonb OR NOT COALESCE(private.is_admin(),false) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access required.';
  END IF;
  IF p_case_id IS NULL OR p_state IS NULL OR p_observed_at IS NULL THEN RAISE EXCEPTION 'Invalid case.'; END IF;
  CASE p_kind
    WHEN 'payment_event' THEN PERFORM 1 FROM public.payment_verification_inbox_v1 WHERE id=p_case_id FOR UPDATE;
    WHEN 'payment_claim' THEN PERFORM 1 FROM public.payments WHERE id=p_case_id FOR UPDATE;
    WHEN 'dispatch' THEN PERFORM 1 FROM public.fulfillment_dispatch_v1 WHERE id=p_case_id FOR UPDATE;
    WHEN 'paid_order' THEN PERFORM 1 FROM public.orders WHERE id=p_case_id FOR UPDATE;
    ELSE RAISE EXCEPTION 'Invalid case type.';
  END CASE;
  IF NOT EXISTS(SELECT 1 FROM private.operations_cases_v1 c WHERE c.kind=p_kind AND c.case_id=p_case_id
       AND c.state=p_state AND c.updated_at=p_observed_at) THEN RETURN false; END IF;
  INSERT INTO public.operation_acknowledgements_v1(kind,case_id,observed_state,observed_at,actor_id)
  VALUES(p_kind,p_case_id,p_state,p_observed_at,actor)
  ON CONFLICT DO NOTHING;
  RETURN true;
END;
$$;

CREATE FUNCTION public.customer_orders_v1(p_before_at timestamptz,p_before_id uuid)
RETURNS TABLE(id uuid,order_number text,created_at timestamptz,currency text,total text,payment_state text,delivery_state text,review_required boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT * FROM private.customer_orders_v1(p_before_at,p_before_id); $$;
CREATE FUNCTION public.customer_order_v1(p_order_number text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT private.customer_order_v1(p_order_number); $$;
CREATE FUNCTION public.operations_queue_v1(p_kind text,p_before_at timestamptz,p_before_id uuid)
RETURNS TABLE(case_id uuid,state text,updated_at timestamptz,order_number text,provider_reference text,reason text,acknowledged boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT * FROM private.operations_queue_v1(p_kind,p_before_at,p_before_id); $$;
CREATE FUNCTION public.acknowledge_operation_v1(p_kind text,p_case_id uuid,p_state text,p_observed_at timestamptz) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.acknowledge_operation_v1(p_kind,p_case_id,p_state,p_observed_at); $$;

REVOKE ALL ON FUNCTION private.customer_orders_v1(timestamptz,uuid),private.customer_order_v1(text),
 private.operations_queue_v1(text,timestamptz,uuid),private.acknowledge_operation_v1(text,uuid,text,timestamptz),
 public.customer_orders_v1(timestamptz,uuid),public.customer_order_v1(text),
 public.operations_queue_v1(text,timestamptz,uuid),public.acknowledge_operation_v1(text,uuid,text,timestamptz)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.customer_orders_v1(timestamptz,uuid),private.customer_order_v1(text),
 private.operations_queue_v1(text,timestamptz,uuid),private.acknowledge_operation_v1(text,uuid,text,timestamptz),
 public.customer_orders_v1(timestamptz,uuid),public.customer_order_v1(text),
 public.operations_queue_v1(text,timestamptz,uuid),public.acknowledge_operation_v1(text,uuid,text,timestamptz)
 TO authenticated;
COMMIT;
