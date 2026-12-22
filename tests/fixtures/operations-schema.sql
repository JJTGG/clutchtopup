-- Synthetic fixture, not a deployed schema.
ALTER TABLE public.orders ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE public.roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL UNIQUE);
CREATE TABLE public.user_roles(user_id uuid NOT NULL REFERENCES auth.users(id),role_id uuid NOT NULL REFERENCES public.roles(id),PRIMARY KEY(user_id,role_id));
CREATE FUNCTION private.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id=ur.role_id WHERE ur.user_id=auth.uid() AND r.name='admin');
$$;
GRANT SELECT,UPDATE,INSERT,DELETE ON public.orders,public.payments,public.transactions,public.fulfillment_requests TO authenticated;
GRANT SELECT,UPDATE,INSERT,DELETE ON public.refunds TO authenticated;
