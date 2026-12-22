-- REVIEW CANDIDATE ONLY. Not a Supabase migration; never run on production.
-- Requires the existing unique index on (user_id, idempotency_key).
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i
    WHERE i.indexrelid = pg_catalog.to_regclass('public.orders_user_id_idempotency_key_uidx')
      AND i.indisunique AND i.indisvalid AND i.indisready
      AND pg_catalog.pg_get_indexdef(i.indexrelid) =
        'CREATE UNIQUE INDEX orders_user_id_idempotency_key_uidx ON public.orders USING btree (user_id, idempotency_key)'
  ) THEN
    RAISE EXCEPTION 'Order idempotency index is missing or incompatible.';
  END IF;
END;
$$;

CREATE FUNCTION private.create_order_v1(
  p_product_id uuid, p_quantity integer, p_fulfillment_data jsonb, p_idempotency_key text
)
RETURNS TABLE(order_id uuid, order_number text, order_status text, total text, currency text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_existing record;
  v_product record;
  v_field jsonb;
  v_key text;
  v_value text;
  v_seen text[] := ARRAY[]::text[];
  v_allowed text[];
  v_region_required boolean;
  v_item_count bigint;
  v_match_count bigint;
  v_id uuid;
  v_number text;
  v_total numeric(18,2);
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CT004', MESSAGE = 'Authentication required.';
  END IF;
  IF p_product_id IS NULL OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100
     OR p_idempotency_key IS NULL OR p_idempotency_key !~ '^[A-Za-z0-9_-]{1,128}$'
     OR p_fulfillment_data IS NULL OR jsonb_typeof(p_fulfillment_data) <> 'object' THEN
    RAISE EXCEPTION USING ERRCODE = 'CT001', MESSAGE = 'Invalid checkout information.';
  END IF;
  IF (SELECT count(*) FROM jsonb_each(p_fulfillment_data)) > 33
     OR EXISTS (
       SELECT 1 FROM jsonb_each(p_fulfillment_data) AS e(key, value)
       WHERE e.key !~ '^[A-Za-z][A-Za-z0-9_]{0,63}$'
          OR e.key IN ('productId','quantity','idempotencyKey','constructor','prototype')
          OR jsonb_typeof(e.value) <> 'string'
          OR octet_length(e.value #>> '{}') > 1024
          OR (e.value #>> '{}') ~ '[[:cntrl:]]'
     ) THEN
    RAISE EXCEPTION USING ERRCODE = 'CT001', MESSAGE = 'Invalid recipient information.';
  END IF;

  -- Serialize retries to the same owner/key. Hash collisions can only cause
  -- extra waiting; the actual lookup and unique index use the exact pair.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || p_idempotency_key, 0));

  SELECT o.id, o.order_number, o.status, o.total, o.currency
  INTO v_existing
  FROM public.orders o
  WHERE o.user_id = v_user AND o.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    SELECT count(*), count(*) FILTER (
      WHERE i.product_id = p_product_id AND i.quantity = p_quantity
    )
    INTO v_item_count, v_match_count
    FROM public.order_items i WHERE i.order_id = v_existing.id;

    IF v_item_count <> 1 OR v_match_count <> 1 OR NOT EXISTS (
      SELECT 1 FROM public.order_fulfillment_data d
      WHERE d.order_id = v_existing.id AND d.data = p_fulfillment_data
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'CT003', MESSAGE = 'Request key conflicts with an existing checkout.';
    END IF;

    -- Replay returns the original purchase and its current status, even if
    -- the product is now disabled or repriced. No new writes.
    RETURN QUERY SELECT v_existing.id, v_existing.order_number,
      v_existing.status::text, v_existing.total::text, v_existing.currency;
    RETURN;
  END IF;

  SELECT p.id, p.name, p.price, p.currency, p.fulfillment_config,
         g.id AS game_id, g.name AS game_name
  INTO v_product FROM public.products p
  JOIN public.games g ON g.id = p.game_id
  WHERE p.id = p_product_id AND p.is_active AND g.is_active
  FOR SHARE OF p, g;

  IF NOT FOUND OR v_product.price <= 0 OR v_product.currency !~ '^[A-Z]{3,10}$' THEN
    RAISE EXCEPTION USING ERRCODE = 'CT002', MESSAGE = 'Product unavailable.';
  END IF;

  -- A mapping is an availability prerequisite, not a supplier reservation.
  PERFORM 1 FROM public.product_provider_mappings m
  JOIN public.catalog_providers cp ON cp.id = m.provider_id
  WHERE m.product_id = p_product_id AND m.available AND cp.is_active
  ORDER BY m.id LIMIT 1 FOR SHARE OF m, cp;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CT002', MESSAGE = 'Product unavailable.';
  END IF;

  IF jsonb_typeof(v_product.fulfillment_config) IS DISTINCT FROM 'object'
     OR jsonb_typeof(v_product.fulfillment_config->'fields') IS DISTINCT FROM 'array'
     OR jsonb_typeof(v_product.fulfillment_config->'regionRequired') IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION USING ERRCODE = 'CT002', MESSAGE = 'Product unavailable.';
  END IF;
  IF jsonb_array_length(v_product.fulfillment_config->'fields') > 32 THEN
    RAISE EXCEPTION USING ERRCODE = 'CT002', MESSAGE = 'Product unavailable.';
  END IF;
  v_region_required := (v_product.fulfillment_config->>'regionRequired')::boolean;

  FOR v_field IN SELECT value FROM jsonb_array_elements(v_product.fulfillment_config->'fields') LOOP
    v_key := v_field->>'key';
    IF jsonb_typeof(v_field) IS DISTINCT FROM 'object'
       OR jsonb_typeof(v_field->'key') IS DISTINCT FROM 'string'
       OR v_key !~ '^[A-Za-z][A-Za-z0-9_]{0,63}$'
       OR v_key IN ('productId','quantity','idempotencyKey','constructor','prototype')
       OR v_key = ANY(v_seen) OR (v_key = 'region' AND v_region_required)
       OR COALESCE(v_field->>'type','') NOT IN ('text','number','select')
       OR jsonb_typeof(v_field->'required') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION USING ERRCODE = 'CT002', MESSAGE = 'Product unavailable.';
    END IF;
    v_seen := array_append(v_seen, v_key);
    IF v_field->>'type' = 'select' THEN
      IF jsonb_typeof(v_field->'options') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION USING ERRCODE = 'CT002', MESSAGE = 'Product unavailable.';
      END IF;
      IF jsonb_array_length(v_field->'options') = 0 OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_field->'options') AS o(value)
        WHERE jsonb_typeof(o.value) <> 'string'
      ) THEN
        RAISE EXCEPTION USING ERRCODE = 'CT002', MESSAGE = 'Product unavailable.';
      END IF;
    END IF;

    v_value := p_fulfillment_data->>v_key;
    IF v_value IS NULL OR v_value ~ '^[[:space:]]*$' THEN
      IF (v_field->>'required')::boolean THEN
        RAISE EXCEPTION USING ERRCODE = 'CT001', MESSAGE = 'Invalid recipient information.';
      END IF;
      CONTINUE;
    END IF;
    IF v_field->>'type' = 'select' AND NOT ((v_field->'options') ? v_value) THEN
      RAISE EXCEPTION USING ERRCODE = 'CT001', MESSAGE = 'Invalid recipient information.';
    END IF;
    IF v_field->>'type' = 'number' THEN
      IF v_value !~ '^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?$' THEN
        RAISE EXCEPTION USING ERRCODE = 'CT001', MESSAGE = 'Invalid recipient information.';
      END IF;
      BEGIN
        PERFORM v_value::double precision;
      EXCEPTION WHEN numeric_value_out_of_range OR invalid_text_representation THEN
        RAISE EXCEPTION USING ERRCODE = 'CT001', MESSAGE = 'Invalid recipient information.';
      END;
    END IF;
  END LOOP;

  v_allowed := v_seen;
  IF v_region_required THEN
    v_allowed := array_append(v_allowed, 'region');
    IF p_fulfillment_data->>'region' IS NULL OR p_fulfillment_data->>'region' ~ '^[[:space:]]*$' THEN
      RAISE EXCEPTION USING ERRCODE = 'CT001', MESSAGE = 'Invalid recipient information.';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_fulfillment_data) AS k(key) WHERE NOT (k.key = ANY(v_allowed))) THEN
    RAISE EXCEPTION USING ERRCODE = 'CT001', MESSAGE = 'Invalid recipient information.';
  END IF;

  IF v_product.price * p_quantity > 9999999999999999.99::numeric THEN
    RAISE EXCEPTION USING ERRCODE = 'CT002', MESSAGE = 'Product unavailable.';
  END IF;
  v_total := v_product.price * p_quantity;
  v_number := 'CT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.orders(order_number,user_id,status,currency,subtotal,discount,total,idempotency_key)
  VALUES(v_number,v_user,'pending',v_product.currency,v_total,0,v_total,p_idempotency_key)
  RETURNING id INTO v_id;

  INSERT INTO public.order_items(order_id,product_id,product_name,unit_price,quantity,subtotal,product_snapshot)
  VALUES(v_id,v_product.id,v_product.name,v_product.price,p_quantity,v_total,
    jsonb_build_object('order_contract','v1','product_id',v_product.id,'game_id',v_product.game_id,
      'game_name',v_product.game_name,'name',v_product.name,'price',v_product.price,
      'currency',v_product.currency,'fulfillment_config',v_product.fulfillment_config));

  INSERT INTO public.order_fulfillment_data(order_id,data) VALUES(v_id,p_fulfillment_data);

  RETURN QUERY SELECT v_id,v_number,'pending'::text,v_total::text,v_product.currency;
END;
$$;

-- Public API stays SECURITY INVOKER; the explicit auth-checked implementation
-- resides in the non-exposed private schema. No default PUBLIC execution.
REVOKE ALL ON FUNCTION private.create_order_v1(uuid,integer,jsonb,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.create_order_v1(uuid,integer,jsonb,text) TO authenticated;

CREATE FUNCTION public.create_order_v1(
  p_product_id uuid, p_quantity integer, p_fulfillment_data jsonb, p_idempotency_key text
)
RETURNS TABLE(order_id uuid, order_number text, order_status text, total text, currency text)
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  SELECT * FROM private.create_order_v1(p_product_id,p_quantity,p_fulfillment_data,p_idempotency_key);
$$;
REVOKE ALL ON FUNCTION public.create_order_v1(uuid,integer,jsonb,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_order_v1(uuid,integer,jsonb,text) TO authenticated;

-- This cutover deliberately disables the old customer-callable entry point.
-- It must be coordinated with application deployment after explicit approval.
REVOKE EXECUTE ON FUNCTION public.create_order_atomic(uuid,integer,jsonb,text) FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
