// 週報CSVを Supabase インポート用に変換するスクリプト
// 使い方: node convert-csv.js <入力CSVパス>
// 例:     node convert-csv.js "C:\Users\岸本真弥\Downloads\週報.csv"

const fs = require("fs");
const path = require("path");

const inputFile = process.argv[2];
if (!inputFile) {
  console.error("使い方: node convert-csv.js <CSVファイルのパス>");
  process.exit(1);
}

// 日本語ヘッダー → DBカラム名のマッピング
const COLUMN_MAP = {
  "提出日": "submitted_at",
  "提出者": "submitter",
  "Q4個人売総【目標】": "q4_target",
  "Q4個人売総【確定】": "q4_confirmed",
  "Q4個人売総【目標達成率】": "q4_achievement_rate",
  "Q4個人売総【確定｜前週差分】": "q4_confirmed_diff",
  "【確定｜前週差分】の主な変動要因": "confirmed_diff_reason",
  "Q4個人売総【見込】": "q4_forecast",
  "Q4個人売総【見込｜前週差分】": "q4_forecast_diff",
  "【見込｜前週差分】の主な変動要因": "forecast_diff_reason",
  "注目の見込み①": "notable_prospect_1",
  "注目の見込み②": "notable_prospect_2",
  "注目の見込み③": "notable_prospect_3",
  "顧客関連の共有": "customer_sharing",
  "コレミテ！": "check_this_out",
  "トラブル共有（ヒヤリハット含む）": "trouble_sharing",
  "1週間の総括（課題・気づき・疑問・独り言）": "weekly_summary",
  "感謝のことば": "gratitude",
  "相談事項": "consultation",
  "よしなしごと": "miscellaneous",
};

// CSV をパース（ダブルクォート・改行含むフィールド対応）
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') { field += '"'; i++; }
      else if (ch === '"') { inQuotes = false; }
      else { field += ch; }
    } else {
      if (ch === '"') { inQuotes = true; }
      else if (ch === ',') { row.push(field); field = ""; }
      else if (ch === '\n' || (ch === '\r' && next === '\n')) {
        if (ch === '\r') i++;
        row.push(field); field = "";
        if (row.some(c => c !== "")) rows.push(row);
        row = [];
      } else { field += ch; }
    }
  }
  if (field || row.length) { row.push(field); if (row.some(c => c !== "")) rows.push(row); }
  return rows;
}

// CSV を文字列に変換（フィールドをクォート）
function toCSVField(val) {
  if (val === null || val === undefined || val === "") return "";
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

try {
  const raw = fs.readFileSync(inputFile, "utf-8");
  const rows = parseCSV(raw);

  if (rows.length < 2) {
    console.error("データが見つかりません（ヘッダー行 + データ行が必要です）");
    process.exit(1);
  }

  const originalHeaders = rows[0];
  console.log(`\n元のヘッダー (${originalHeaders.length}列):`);
  originalHeaders.forEach((h, i) => console.log(`  [${i}] "${h}"`));

  // マッピングできる列だけ抽出
  const mappedCols = [];
  originalHeaders.forEach((h, i) => {
    const trimmed = h.trim();
    if (COLUMN_MAP[trimmed]) {
      mappedCols.push({ originalIndex: i, dbName: COLUMN_MAP[trimmed] });
    }
  });

  console.log(`\nマッピング成功: ${mappedCols.length}列`);
  mappedCols.forEach(c => console.log(`  "${originalHeaders[c.originalIndex]}" → "${c.dbName}"`));

  if (!mappedCols.find(c => c.dbName === "submitter")) {
    console.error('\nエラー: "提出者" 列が見つかりません。ヘッダー行を確認してください。');
    process.exit(1);
  }

  // 変換後CSV生成
  const newHeaders = mappedCols.map(c => c.dbName);
  const outputRows = [newHeaders.join(",")];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const newRow = mappedCols.map(c => toCSVField(row[c.originalIndex] ?? ""));
    outputRows.push(newRow.join(","));
  }

  const outputFile = path.join(
    path.dirname(inputFile),
    "weekly_reports_import.csv"
  );
  fs.writeFileSync(outputFile, outputRows.join("\n"), "utf-8");

  console.log(`\n✅ 変換完了！`);
  console.log(`   出力ファイル: ${outputFile}`);
  console.log(`   行数: ${outputRows.length - 1} 件`);
  console.log(`\nこのファイルを Supabase にインポートしてください。`);

} catch (err) {
  console.error("エラー:", err.message);
  process.exit(1);
}
