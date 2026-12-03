ALTER TABLE public.gb_subscores DROP CONSTRAINT IF EXISTS gb_subscores_slot_check;
ALTER TABLE public.gb_subscores ADD CONSTRAINT gb_subscores_slot_check CHECK (slot >= 0 AND slot < 60);