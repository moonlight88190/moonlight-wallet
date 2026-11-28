DROP POLICY IF EXISTS "vouchers_read_authenticated" ON public.vouchers;
REVOKE SELECT ON TABLE public.vouchers FROM anon, authenticated;