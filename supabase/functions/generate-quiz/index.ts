import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const body = await req.json().catch(() => ({}));
    const count = Math.min(Math.max(parseInt(body.count) || 10, 1), 20);
    const batchId = `batch_${Date.now()}`;

    // 週報データを取得（定性データが充実しているものを優先）
    const { data: reports, error: fetchError } = await supabase
      .from("weekly_reports")
      .select(
        "submitter, submitted_at, check_this_out, weekly_summary, gratitude, consultation, miscellaneous, customer_sharing, trouble_sharing, confirmed_diff_reason, forecast_diff_reason"
      )
      .order("submitted_at", { ascending: false })
      .limit(100);

    if (fetchError) throw new Error(`DB取得エラー: ${fetchError.message}`);
    if (!reports || reports.length === 0) {
      throw new Error(
        "週報データが見つかりません。先にデータをインポートしてください。"
      );
    }

    // 定性コンテンツが充実しているレコードを絞り込む
    const qualitativeFields = [
      "check_this_out",
      "weekly_summary",
      "gratitude",
      "consultation",
      "miscellaneous",
      "customer_sharing",
      "trouble_sharing",
    ];

    const richReports = reports
      .filter((r) =>
        qualitativeFields.some((f) => r[f] && r[f].trim().length > 15)
      )
      .slice(0, 30); // Geminiに送る最大件数

    if (richReports.length === 0) {
      throw new Error(
        "定性コンテンツが十分な週報データが見つかりません。週報の内容を確認してください。"
      );
    }

    // Gemini に送るデータを整形（個人情報は最小限に）
    const reportsForPrompt = richReports.map((r) => ({
      提出者: r.submitter,
      提出日: r.submitted_at,
      コレミテ: r.check_this_out || null,
      総括_課題気づき独り言: r.weekly_summary || null,
      感謝のことば: r.gratitude || null,
      相談事項: r.consultation || null,
      よしなしごと: r.miscellaneous || null,
      顧客共有: r.customer_sharing || null,
      トラブル共有: r.trouble_sharing || null,
    }));

    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiApiKey) throw new Error("GEMINI_API_KEY が設定されていません");

    const prompt = `あなたは社内イベントの司会者です。以下の社員週報データから、オフラインパーティー向けの楽しい4択クイズを${count}問作成してください。

【クイズ作成ルール】
- 必ず定性的な内容（趣味・推し・エピソード・感想・面白い出来事・印象的な発言・感謝のエピソード）を題材にすること
- 売上・数値などの定量データは絶対に使わないこと
- 問題文は「〇〇さんが週報の「〜」で語っていた〜はなんでしょう？」という形式を基本にすること
- 盛り上がる・笑える・意外性のある問題を優先すること（推し、趣味、ハプニング、感謝エピソードなど）
- 4択の正解は1つ、残り3つはもっともらしい「惜しい不正解」にすること
- 同じ提出者に問題が偏らないよう分散させること
- 内容がない（null・空）フィールドは絶対に使わないこと

【週報データ】
${JSON.stringify(reportsForPrompt, null, 2)}

【出力形式】
以下のJSON配列のみを出力してください。他のテキスト・説明・マークダウンは一切不要です。
[
  {
    "question": "〇〇さんが週報の「よしなしごと」で熱く語っていたアイドルは誰でしょう？",
    "option_a": "選択肢A",
    "option_b": "選択肢B",
    "option_c": "選択肢C",
    "option_d": "選択肢D",
    "correct_answer": "A",
    "explanation": "週報より引用：「〜〜〜」と語っていました。",
    "submitter": "提出者名"
  }
]`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiApiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.9,
            maxOutputTokens: 8192,
          },
        }),
      }
    );

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      throw new Error(`Gemini API エラー: ${errText}`);
    }

    const geminiData = await geminiRes.json();
    const rawText =
      geminiData?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

    // JSON配列部分を抽出してパース
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      throw new Error(
        `GeminiのレスポンスからJSONを抽出できませんでした。レスポンス: ${rawText.slice(0, 200)}`
      );
    }

    let quizzes: any[];
    try {
      quizzes = JSON.parse(jsonMatch[0]);
    } catch {
      throw new Error("GeminiのレスポンスのJSONパースに失敗しました");
    }

    // バリデーション
    const validQuizzes = quizzes.filter(
      (q) =>
        q.question &&
        q.option_a &&
        q.option_b &&
        q.option_c &&
        q.option_d &&
        ["A", "B", "C", "D"].includes(q.correct_answer?.toUpperCase())
    );

    if (validQuizzes.length === 0) {
      throw new Error("有効なクイズが生成されませんでした");
    }

    // DBに保存
    const toInsert = validQuizzes.map((q: any) => ({
      question: q.question,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      correct_answer: q.correct_answer.toUpperCase(),
      explanation: q.explanation ?? "",
      submitter: q.submitter ?? "",
      batch_id: batchId,
    }));

    const { data: saved, error: insertError } = await supabase
      .from("quizzes")
      .insert(toInsert)
      .select();

    if (insertError) throw new Error(`クイズ保存エラー: ${insertError.message}`);

    return new Response(
      JSON.stringify({
        success: true,
        count: saved.length,
        batch_id: batchId,
        quizzes: saved,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err: any) {
    console.error("generate-quiz error:", err);
    return new Response(
      JSON.stringify({ success: false, error: err.message }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
