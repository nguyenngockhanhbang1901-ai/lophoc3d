-- Trò chơi trong slide · bổ sung (chỉ thêm, không xóa gì).
-- slide_game_runs: lượt được mở khi giáo viên trình chiếu tới slide (visible, học sinh thấy hình/tiêu đề
-- chờ); F1 ghi started_at; F2 là answers_shown. released_at cũ không còn dùng.
ALTER TABLE public.slide_game_runs
  ADD COLUMN visible boolean NOT NULL DEFAULT true,
  ADD COLUMN shown_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN started_at timestamptz;
CREATE INDEX slide_game_runs_visible_idx ON public.slide_game_runs (classroom_id, visible, shown_at DESC);

-- slide_game_players: player_key = "team:3" | "name:<họ tên thường>" | "exam:<id>", duy nhất trong lượt.
-- access_hash giữ bí mật riêng của người chơi (chỉ ở máy chủ) để tạo khóa tham gia.
ALTER TABLE public.slide_game_players
  ADD COLUMN player_key text NOT NULL DEFAULT '' CHECK (char_length(player_key) <= 120);
CREATE UNIQUE INDEX slide_game_players_key_idx ON public.slide_game_players (run_id, player_key) WHERE player_key <> '';

-- Ảnh bài làm của câu tự luận (khi giáo viên chọn "Chụp ảnh bài làm"); câu trả lời lưu "photo:<id>".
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
