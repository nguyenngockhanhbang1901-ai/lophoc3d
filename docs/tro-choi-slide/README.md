# Trò chơi trong slide (Chế độ bài tập)

- `01-luot-choi.sql` (migration 0014) — bảng `slide_game_runs`, `slide_game_players`.
- `02-hien-thi-va-anh.sql` (migration 0015) — thêm cột `visible`, `shown_at`, `started_at`, `player_key` và bảng `slide_game_photos`.

Cả ba bảng chỉ dành cho service_role; mọi truy cập qua `src/lib/slides/game-run.functions.ts`.
