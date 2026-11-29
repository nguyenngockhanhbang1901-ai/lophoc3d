ALTER TABLE public.slide_game_runs
  ADD COLUMN visible boolean NOT NULL DEFAULT true,
  ADD COLUMN shown_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN started_at timestamptz;
CREATE INDEX slide_game_runs_visible_idx ON public.slide_game_runs (classroom_id, visible, shown_at DESC);

ALTER TABLE public.slide_game_players
  ADD COLUMN player_key text NOT NULL DEFAULT '' CHECK (char_length(player_key) <= 120);
CREATE UNIQUE INDEX slide_game_players_key_idx ON public.slide_game_players (run_id, player_key) WHERE player_key <> '';

CREATE TABLE public.slide_game_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.slide_game_runs(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.slide_game_players(id) ON DELETE CASCADE,
  step integer NOT NULL CHECK (step >= 0),
  src text NOT NULL CHECK (char_length(src) <= 400000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX slide_game_photos_player_idx ON public.slide_game_photos (player_id, step);
GRANT ALL ON public.slide_game_photos TO service_role;
ALTER TABLE public.slide_game_photos ENABLE ROW LEVEL SECURITY;