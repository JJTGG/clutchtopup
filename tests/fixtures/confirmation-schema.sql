-- Synthetic extension; not a production export.
CREATE TYPE public.transaction_type AS ENUM ('payment','refund','reversal');
CREATE TYPE public.transaction_status AS ENUM ('pending','confirmed','failed','reversed');
CREATE TABLE public.transactions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES public.orders(id),
 payment_id uuid REFERENCES public.payments(id),
 type public.transaction_type NOT NULL,status public.transaction_status NOT NULL,
 amount numeric(18,2) NOT NULL CHECK(amount>0),currency text NOT NULL,
 reference text NOT NULL UNIQUE,metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.transactions TO service_role;
ALTER TABLE public.orders ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE FUNCTION public.confirm_payment_atomic(uuid,text,numeric,text) RETURNS void LANGUAGE sql AS $$ SELECT NULL::void $$;

CREATE TYPE public.refund_status AS ENUM ('pending','processing','completed','failed','cancelled');
CREATE TABLE public.refunds(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid NOT NULL REFERENCES public.orders(id),
 payment_id uuid NOT NULL REFERENCES public.payments(id),amount numeric(18,2) NOT NULL,currency text NOT NULL,
 status public.refund_status NOT NULL DEFAULT 'pending');
GRANT SELECT ON public.refunds TO service_role;
