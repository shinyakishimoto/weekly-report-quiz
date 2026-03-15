-- =====================================================
-- 週報クイズアプリ データベーススキーマ
-- Supabase SQL Editor で実行してください
-- =====================================================

-- 週報テーブル
CREATE TABLE IF NOT EXISTS weekly_reports (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  submitted_at DATE,
  submitter TEXT NOT NULL,
  q4_target NUMERIC,
  q4_confirmed NUMERIC,
  q4_achievement_rate NUMERIC,
  q4_confirmed_diff NUMERIC,
  confirmed_diff_reason TEXT,       -- 【確定｜前週差分】の主な変動要因
  q4_forecast NUMERIC,
  q4_forecast_diff NUMERIC,
  forecast_diff_reason TEXT,        -- 【見込｜前週差分】の主な変動要因
  notable_prospect_1 TEXT,          -- 注目の見込み①
  notable_prospect_2 TEXT,          -- 注目の見込み②
  notable_prospect_3 TEXT,          -- 注目の見込み③
  customer_sharing TEXT,            -- 顧客関連の共有
  check_this_out TEXT,              -- コレミテ！
  trouble_sharing TEXT,             -- トラブル共有（ヒヤリハット含む）
  weekly_summary TEXT,              -- 1週間の総括（課題・気づき・疑問・独り言）
  gratitude TEXT,                   -- 感謝のことば
  consultation TEXT,                -- 相談事項
  miscellaneous TEXT,               -- よしなしごと
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- クイズテーブル
CREATE TABLE IF NOT EXISTS quizzes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  question TEXT NOT NULL,
  option_a TEXT NOT NULL,
  option_b TEXT NOT NULL,
  option_c TEXT NOT NULL,
  option_d TEXT NOT NULL,
  correct_answer TEXT NOT NULL CHECK (correct_answer IN ('A', 'B', 'C', 'D')),
  explanation TEXT,
  submitter TEXT,
  batch_id TEXT,    -- クイズセット識別用（同時に生成したグループ）
  used BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- インデックス
CREATE INDEX IF NOT EXISTS idx_weekly_reports_submitter ON weekly_reports(submitter);
CREATE INDEX IF NOT EXISTS idx_weekly_reports_submitted_at ON weekly_reports(submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_quizzes_batch_id ON quizzes(batch_id);
CREATE INDEX IF NOT EXISTS idx_quizzes_created_at ON quizzes(created_at DESC);

-- RLS (Row Level Security) 設定
ALTER TABLE weekly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE quizzes ENABLE ROW LEVEL SECURITY;

-- 匿名ユーザーも読み取り可能（ゲーム画面用）
CREATE POLICY "Public read weekly_reports" ON weekly_reports
  FOR SELECT TO anon USING (true);

CREATE POLICY "Public read quizzes" ON quizzes
  FOR SELECT TO anon USING (true);

-- Edge Function (service role) のみ書き込み可能（RLSをバイパス）
-- ※ service_role キーを使う Edge Function は自動的にバイパスされます

-- =====================================================
-- スプレッドシートからCSVインポート後の確認クエリ
-- =====================================================
-- SELECT COUNT(*) FROM weekly_reports;
-- SELECT submitter, COUNT(*) as weeks FROM weekly_reports GROUP BY submitter ORDER BY weeks DESC;
