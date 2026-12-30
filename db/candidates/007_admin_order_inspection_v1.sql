-- REVIEW CANDIDATE ONLY. Apply in disposable environments; no production writes authorized.
BEGIN;
-- Global keyset and bounded order-scoped evidence queries.
CREATE INDEX orders_v1_admin_history_idx ON public.orders(created_at DESC,id DESC);
CREATE INDEX payments_v1_admin_history_idx ON public.payments(order_id,created_at DESC,id DESC);
CREATE INDEX transactions_v1_admin_history_idx ON public.transactions(order_id,created_at DESC,id DESC);
CREATE INDEX refunds_v1_admin_history_idx ON public.refunds(order_id,id);
CREATE INDEX order_items_v1_admin_history_idx ON public.order_items(order_id,id);

CREATE FUNCTION private.admin_orders_v1(p_order_number text,p_before_at timestamptz,p_before_id uuid)
RETURNS TABLE(id uuid,order_number text,created_at timestamptz,currency text,total text,
 payment_state text,delivery_state text,review_required boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->'is_anonymous' IS DISTINCT FROM 'false'::jsonb OR NOT COALESCE(private.is_admin(),false) THEN
   RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access required.';
 END IF;
 IF (p_order_number IS NOT NULL AND p_order_number !~ '^[A-Za-z0-9_-]{1,100}$')
    OR (p_before_at IS NULL)<>(p_before_id IS NULL) THEN RAISE EXCEPTION 'Invalid order query.'; END IF;
 RETURN QUERY SELECT o.id,o.order_number,o.created_at,o.currency,o.total::text,s.payment_state,s.delivery_state,s.review_required
 FROM (SELECT x.id,x.order_number,x.created_at,x.currency,x.total FROM public.orders x
   WHERE (p_order_number IS NULL OR x.order_number=p_order_number)
   AND (p_before_at IS NULL OR (x.created_at,x.id)<(p_before_at,p_before_id))
   ORDER BY x.created_at DESC,x.id DESC LIMIT 26) o
 CROSS JOIN LATERAL private.order_state_v1(o.id) s
 ORDER BY o.created_at DESC,o.id DESC;
END;
$$;

CREATE FUNCTION private.admin_order_v1(p_order_number text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->'is_anonymous' IS DISTINCT FROM 'false'::jsonb OR NOT COALESCE(private.is_admin(),false) THEN
   RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access required.';
 END IF;
 IF p_order_number IS NULL OR p_order_number !~ '^[A-Za-z0-9_-]{1,100}$' THEN RAISE EXCEPTION 'Invalid order number.'; END IF;
 SELECT jsonb_build_object('id',o.id,'order_number',o.order_number,'created_at',o.created_at,
   'currency',o.currency,'total',o.total::text,'payment_state',s.payment_state,'delivery_state',s.delivery_state,
   'review_required',s.review_required,'can_pay',false,
   'items',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',i.id,'name',i.product_name,'quantity',i.quantity,
      'subtotal',i.subtotal::text) ORDER BY i.id) FROM (SELECT id,product_name,quantity,subtotal FROM public.order_items WHERE order_id=o.id ORDER BY id LIMIT 101) i),'[]'::jsonb),
   'transactions',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',t.id,'type',t.type,'status',t.status,
      'amount',t.amount::text,'currency',t.currency,'created_at',t.created_at) ORDER BY t.created_at DESC,t.id DESC)
      FROM (SELECT id,type,status,amount,currency,created_at FROM public.transactions WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 51) t),'[]'::jsonb),
   'payments',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'provider',p.provider,'status',p.status,
      'amount',p.amount::text,'currency',p.currency,'created_at',p.created_at) ORDER BY p.created_at DESC,p.id DESC)
      FROM (SELECT id,provider,status,amount,currency,created_at FROM public.payments WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 26) p),'[]'::jsonb),
   'refunds',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',r.id,'payment_id',r.payment_id,'status',r.status,
      'amount',r.amount::text,'currency',r.currency) ORDER BY r.id)
      FROM (SELECT id,payment_id,status,amount,currency FROM public.refunds WHERE order_id=o.id ORDER BY id LIMIT 26) r),'[]'::jsonb),
   'observations',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',v.id,'payment_id',v.payment_id,
      'disposition',v.disposition,'reason',CASE WHEN v.reason ~ '^[a-z_]{1,100}$' THEN v.reason ELSE 'unknown_reason' END,
      'amount',CASE WHEN v.amount_text ~ '^(0|[1-9][0-9]{0,15})(\.[0-9]{1,2})?$' THEN (v.amount_text::numeric(18,2))::text ELSE NULL END,
      'currency',CASE WHEN v.currency ~ '^[A-Z]{3,10}$' THEN v.currency ELSE NULL END,'created_at',v.created_at)
      ORDER BY v.created_at DESC,v.id DESC)
      FROM (SELECT v.id,v.payment_id,v.disposition,v.reason,v.amount_text,v.currency,v.created_at
       FROM public.payment_verification_observations_v1 v JOIN public.payments p ON p.id=v.payment_id
       WHERE p.order_id=o.id ORDER BY v.created_at DESC,v.id DESC LIMIT 51) v),'[]'::jsonb))
 INTO result FROM public.orders o CROSS JOIN LATERAL private.order_state_v1(o.id) s
 WHERE o.order_number=p_order_number;
 RETURN result;
END;
$$;

CREATE FUNCTION public.admin_orders_v1(p_order_number text,p_before_at timestamptz,p_before_id uuid)
RETURNS TABLE(id uuid,order_number text,created_at timestamptz,currency text,total text,
 payment_state text,delivery_state text,review_required boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT * FROM private.admin_orders_v1(p_order_number,p_before_at,p_before_id); $$;
CREATE FUNCTION public.admin_order_v1(p_order_number text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT private.admin_order_v1(p_order_number); $$;
REVOKE ALL ON FUNCTION private.admin_orders_v1(text,timestamptz,uuid),private.admin_order_v1(text),
 public.admin_orders_v1(text,timestamptz,uuid),public.admin_order_v1(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.admin_orders_v1(text,timestamptz,uuid),private.admin_order_v1(text),
 public.admin_orders_v1(text,timestamptz,uuid),public.admin_order_v1(text) TO authenticated;
COMMIT;
