-- REVIEW CANDIDATE ONLY. No supplier balance or live checkout is enabled.
BEGIN;
DO $$
BEGIN
  IF to_regprocedure('public.customer_order_v1(text)') IS NULL THEN
    RAISE EXCEPTION 'Order operations prerequisites missing.';
  END IF;
END;
$$;
-- Public catalog consumers must not query restricted supplier mappings.
-- Return only eligibility IDs, never provider identities or financial terms.
CREATE FUNCTION private.catalog_sellable_v1(p_product_ids uuid[])
RETURNS TABLE(product_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT p.id FROM public.products p JOIN public.games g ON g.id=p.game_id
 WHERE cardinality(p_product_ids) BETWEEN 1 AND 1000 AND p.id=ANY(p_product_ids)
   AND p.is_active AND g.is_active AND p.currency='NGN'
   AND p.price>0 AND p.price<=999999999999.99
   AND EXISTS(SELECT 1 FROM public.product_provider_mappings m JOIN public.catalog_providers cp ON cp.id=m.provider_id
      WHERE m.product_id=p.id AND m.available AND cp.is_active AND m.currency=p.currency
        AND m.provider_cost>0 AND m.provider_cost<p.price AND m.provider_cost=round(m.provider_cost,2));
$$;
CREATE FUNCTION public.catalog_sellable_v1(p_product_ids uuid[])
RETURNS TABLE(product_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT * FROM private.catalog_sellable_v1(p_product_ids); $$;
GRANT USAGE ON SCHEMA private TO anon;
REVOKE ALL ON FUNCTION private.catalog_sellable_v1(uuid[]),public.catalog_sellable_v1(uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.catalog_sellable_v1(uuid[]),public.catalog_sellable_v1(uuid[]) TO anon,authenticated;
COMMIT;
