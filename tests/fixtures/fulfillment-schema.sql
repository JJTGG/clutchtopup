-- Synthetic extension, not a schema export or migration.
ALTER TABLE public.product_provider_mappings ADD COLUMN region text;
ALTER TABLE public.product_provider_mappings ADD COLUMN fulfillment_fields jsonb NOT NULL DEFAULT '[]';
CREATE TABLE public.fulfillment_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES public.orders(id),
 order_item_id uuid NOT NULL REFERENCES public.order_items(id),provider text NOT NULL,provider_reference text);
CREATE TABLE public.fulfillment_provider_orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),fulfillment_request_id uuid NOT NULL REFERENCES public.fulfillment_requests(id),
 provider text NOT NULL,provider_reference text NOT NULL);
GRANT SELECT,UPDATE ON public.products,public.games,public.catalog_providers,public.product_provider_mappings TO service_role;
GRANT SELECT ON public.fulfillment_requests,public.fulfillment_provider_orders TO service_role;
