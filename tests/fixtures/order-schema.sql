-- Synthetic contract fixture, not an export or production migration.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE SCHEMA private;
GRANT USAGE ON SCHEMA public, private, auth TO authenticated;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('is_anonymous',COALESCE(nullif(current_setting('request.jwt.claim.is_anonymous',true),'')::boolean,false))
$$;
CREATE TABLE public.games(id uuid PRIMARY KEY, name text NOT NULL, slug text NOT NULL UNIQUE, is_active boolean NOT NULL DEFAULT true);
CREATE TABLE public.products(id uuid PRIMARY KEY, game_id uuid NOT NULL REFERENCES public.games(id), name text NOT NULL, slug text NOT NULL UNIQUE, price numeric(18,2) NOT NULL CHECK (price>=0), currency text NOT NULL, is_active boolean NOT NULL DEFAULT true, fulfillment_config jsonb NOT NULL);
CREATE TABLE public.catalog_providers(id uuid PRIMARY KEY, slug text NOT NULL UNIQUE, name text NOT NULL, is_active boolean NOT NULL DEFAULT true);
CREATE TABLE public.product_provider_mappings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id uuid NOT NULL REFERENCES public.products(id), provider_id uuid NOT NULL REFERENCES public.catalog_providers(id), provider_product_id text NOT NULL, currency text NOT NULL, provider_cost numeric NOT NULL, available boolean NOT NULL DEFAULT true);
CREATE TYPE public.order_status AS ENUM ('pending','paid','processing','completed','cancelled','failed');
CREATE TABLE public.orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_number text UNIQUE NOT NULL, user_id uuid NOT NULL REFERENCES auth.users(id), status public.order_status NOT NULL, currency text NOT NULL, subtotal numeric(18,2) NOT NULL, discount numeric(18,2) NOT NULL, total numeric(18,2) NOT NULL CHECK(total=subtotal-discount), idempotency_key text NOT NULL);
CREATE UNIQUE INDEX orders_user_id_idempotency_key_uidx ON public.orders(user_id,idempotency_key);
CREATE TABLE public.order_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES public.orders(id), product_id uuid NOT NULL REFERENCES public.products(id), product_name text NOT NULL, unit_price numeric(18,2) NOT NULL, quantity integer NOT NULL CHECK(quantity>0), subtotal numeric(18,2) NOT NULL CHECK(subtotal=unit_price*quantity), product_snapshot jsonb NOT NULL);
CREATE TABLE public.order_fulfillment_data(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id), data jsonb NOT NULL);
-- Stub old entry point so the candidate's revoke statement is exercised.
CREATE FUNCTION public.create_order_atomic(uuid,integer,jsonb,text) RETURNS void LANGUAGE sql AS $$ SELECT NULL::void $$;
GRANT EXECUTE ON FUNCTION public.create_order_atomic(uuid,integer,jsonb,text) TO authenticated;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_fulfillment_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_provider_mappings ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT ON public.orders,public.order_items,public.order_fulfillment_data TO authenticated;
GRANT SELECT ON public.product_provider_mappings TO authenticated;
CREATE POLICY orders_own ON public.orders FOR SELECT TO authenticated USING(user_id=auth.uid());
