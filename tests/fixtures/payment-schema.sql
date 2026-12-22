-- Synthetic extension of the order fixture; not a deployed schema export.
CREATE TYPE public.payment_status AS ENUM ('pending','confirmed','failed','abandoned','reversed','refunded');
CREATE TABLE public.payments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES public.orders(id),
 provider text NOT NULL, provider_reference text, idempotency_key text NOT NULL UNIQUE,
 amount numeric(18,2) NOT NULL CHECK(amount>0), currency text NOT NULL,
 status public.payment_status NOT NULL, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX payments_provider_reference_uidx ON public.payments(provider,provider_reference) WHERE provider_reference IS NOT NULL;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.payments,public.orders,public.order_items,public.order_fulfillment_data TO service_role;
GRANT USAGE ON SCHEMA public TO service_role;
CREATE FUNCTION public.initialize_payment_atomic(uuid,text,text) RETURNS void LANGUAGE sql AS $$ SELECT NULL::void $$;
CREATE FUNCTION public.finalize_payment_initialization(uuid,text,text) RETURNS void LANGUAGE sql AS $$ SELECT NULL::void $$;
