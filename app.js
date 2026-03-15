/* =====================================================
   週報クイズ – メインロジック
   ===================================================== */

// ---------- 状態管理 ----------
const state = {
  supabaseUrl: "",
  supabaseKey: "",
  supabase: null,
  teams: [],          // [{ name, score, colorIndex }]
  quizzes: [],        // DBから取得したクイズ配列
  currentIndex: 0,
  answerRevealed: false,
  hostVisible: true,
  quizCount: 10,
};

// チームカラーパレット
const COLORS = [
  "#e94560", "#4ecca3", "#f5a623", "#a855f7",
  "#3b82f6", "#10b981", "#f97316", "#ec4899",
];

// ---------- フェーズ切り替え ----------
function showPhase(id) {
  document.querySelectorAll(".phase").forEach((p) => p.classList.remove("active"));
  document.getElementById(`phase-${id}`).classList.add("active");
}

// ---------- チーム管理 ----------
function addTeam() {
  const container = document.getElementById("teams-container");
  const div = document.createElement("div");
  div.className = "team-row";
  div.innerHTML = `
    <input type="text" class="team-input" placeholder="チーム名" />
    <button class="btn-remove" onclick="removeTeam(this)">✕</button>
  `;
  container.appendChild(div);
}

function removeTeam(btn) {
  const container = document.getElementById("teams-container");
  if (container.children.length <= 2) {
    alert("チームは2つ以上必要です");
    return;
  }
  btn.parentElement.remove();
}

// ---------- ゲーム開始 ----------
async function startGame() {
  const url = document.getElementById("supabase-url").value.trim();
  const key = document.getElementById("supabase-key").value.trim();
  const count = parseInt(document.getElementById("quiz-count").value) || 10;

  if (!url || !key) {
    alert("Supabase の URL と Anon Key を入力してください");
    return;
  }

  const teamNames = Array.from(document.querySelectorAll(".team-input"))
    .map((i) => i.value.trim())
    .filter(Boolean);

  if (teamNames.length < 2) {
    alert("チームを2つ以上設定してください");
    return;
  }

  state.supabaseUrl = url;
  state.supabaseKey = key;
  state.quizCount = count;
  state.teams = teamNames.map((name, i) => ({ name, score: 0, colorIndex: i }));
  state.supabase = supabase.createClient(url, key);
  state.currentIndex = 0;
  state.answerRevealed = false;

  showPhase("loading");

  try {
    document.getElementById("loading-status").textContent = "Gemini API に接続中...";

    const res = await fetch(`${url}/functions/v1/generate-quiz`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({ count }),
    });

    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.error || "クイズ生成に失敗しました");
    }

    state.quizzes = data.quizzes;

    if (state.quizzes.length === 0) {
      throw new Error("クイズが生成されませんでした。週報データを確認してください。");
    }

    initGameUI();
    showPhase("game");
  } catch (err) {
    alert(`❌ エラー: ${err.message}`);
    showPhase("setup");
  }
}

// ---------- ゲームUI初期化 ----------
function initGameUI() {
  renderScoreboard();
  loadQuestion(0);
  setHostPanelVisible(true);
}

// ---------- スコアボード描画 ----------
function renderScoreboard() {
  const el = document.getElementById("team-scores");
  el.innerHTML = state.teams
    .map(
      (t, i) => `
      <div class="score-badge" id="badge-${i}" style="background:${COLORS[t.colorIndex % COLORS.length]}">
        <span class="score-name">${escapeHtml(t.name)}</span>
        <span class="score-num" id="score-val-${i}">${t.score}</span>
      </div>`
    )
    .join("");

  document.getElementById("q-progress").textContent =
    `Q${state.currentIndex + 1} / ${state.quizzes.length}`;
}

// ---------- 問題読み込み ----------
function loadQuestion(index) {
  const quiz = state.quizzes[index];
  if (!quiz) return;

  state.answerRevealed = false;

  // リセット
  document.getElementById("answer-box").classList.add("hidden");
  document.getElementById("next-btn").classList.add("hidden");
  document.getElementById("reveal-btn").disabled = false;

  ["A", "B", "C", "D"].forEach((l) => {
    const btn = document.getElementById(`opt-${l}`);
    btn.className = "opt-btn";
    btn.disabled = false;
  });

  // 問題セット
  document.getElementById("q-number").textContent = `Q${index + 1}`;
  document.getElementById("q-text").textContent = quiz.question;
  document.getElementById("text-A").textContent = quiz.option_a;
  document.getElementById("text-B").textContent = quiz.option_b;
  document.getElementById("text-C").textContent = quiz.option_c;
  document.getElementById("text-D").textContent = quiz.option_d;

  // 進行表示
  document.getElementById("q-progress").textContent =
    `Q${index + 1} / ${state.quizzes.length}`;

  renderAwardButtons();
}

// ---------- 選択肢ハイライト（MC が指示するビジュアル用） ----------
function highlightOption(letter) {
  if (state.answerRevealed) return;
  ["A", "B", "C", "D"].forEach((l) => {
    document.getElementById(`opt-${l}`).classList.remove("selected");
  });
  document.getElementById(`opt-${letter}`).classList.add("selected");
}

// ---------- 答え合わせ ----------
function revealAnswer() {
  if (state.answerRevealed) return;
  const quiz = state.quizzes[state.currentIndex];
  const correct = quiz.correct_answer.toUpperCase();

  state.answerRevealed = true;
  document.getElementById("reveal-btn").disabled = true;

  // 正解・不正解の色付け
  ["A", "B", "C", "D"].forEach((l) => {
    const btn = document.getElementById(`opt-${l}`);
    btn.classList.add(l === correct ? "correct" : "incorrect");
    btn.disabled = true;
  });

  // 解説表示
  document.getElementById("answer-letter").textContent = correct;
  document.getElementById("answer-explanation").textContent =
    quiz.explanation || "";
  document.getElementById("answer-box").classList.remove("hidden");

  // 次へボタン
  if (state.currentIndex < state.quizzes.length - 1) {
    document.getElementById("next-btn").classList.remove("hidden");
  } else {
    // 最後の問題
    const endBtn = document.createElement("button");
    endBtn.className = "btn-next";
    endBtn.textContent = "🏁 結果発表";
    endBtn.onclick = showResults;
    document.getElementById("next-btn").insertAdjacentElement("afterend", endBtn);
  }
}

// ---------- 点数付与 ----------
function awardPoints(teamIndex) {
  state.teams[teamIndex].score += 10;

  // スコア更新
  document.getElementById(`score-val-${teamIndex}`).textContent =
    state.teams[teamIndex].score;

  // バッジポップアニメ
  const badge = document.getElementById(`badge-${teamIndex}`);
  badge.classList.remove("pop");
  void badge.offsetWidth; // reflow
  badge.classList.add("pop");
}

// ---------- 付与ボタン描画 ----------
function renderAwardButtons() {
  const el = document.getElementById("award-buttons");
  el.innerHTML = state.teams
    .map(
      (t, i) =>
        `<button class="btn-award" onclick="awardPoints(${i})" style="background:${COLORS[t.colorIndex % COLORS.length]}">
          ${escapeHtml(t.name)}
        </button>`
    )
    .join("");
}

// ---------- 次の問題 ----------
function nextQuestion() {
  state.currentIndex++;
  if (state.currentIndex >= state.quizzes.length) {
    showResults();
  } else {
    loadQuestion(state.currentIndex);
  }
}

// ---------- ホストパネル表示切替 ----------
function setHostPanelVisible(visible) {
  state.hostVisible = visible;
  document.getElementById("host-controls").style.display = visible ? "flex" : "none";
  document.getElementById("toggle-host-btn").textContent = visible
    ? "🙈 MC非表示"
    : "🎮 MC表示";
}
function toggleHostPanel() {
  setHostPanelVisible(!state.hostVisible);
}

// キーボードショートカット
document.addEventListener("keydown", (e) => {
  const phase = document.querySelector(".phase.active")?.id;
  if (phase !== "phase-game") return;

  switch (e.key.toUpperCase()) {
    case "H": toggleHostPanel(); break;
    case " ":
    case "ENTER":
      if (!state.answerRevealed) {
        revealAnswer();
      } else if (!document.getElementById("next-btn").classList.contains("hidden")) {
        nextQuestion();
      }
      e.preventDefault();
      break;
  }
});

// ---------- 終了確認 ----------
function confirmEndGame() {
  if (confirm("ゲームを終了して結果発表に進みますか？")) {
    showResults();
  }
}

// ---------- 結果発表 ----------
function showResults() {
  const sorted = [...state.teams]
    .map((t, i) => ({ ...t, originalIndex: i }))
    .sort((a, b) => b.score - a.score);

  const medals = ["🥇", "🥈", "🥉"];

  document.getElementById("final-ranking").innerHTML = sorted
    .map(
      (t, rank) => `
      <div class="rank-row rank-${rank + 1}">
        <span class="rank-medal">${medals[rank] || `${rank + 1}位`}</span>
        <span class="rank-name" style="color:${COLORS[t.colorIndex % COLORS.length]}">${escapeHtml(t.name)}</span>
        <span class="rank-score">${t.score}点</span>
      </div>`
    )
    .join("");

  document.getElementById("winner-banner").textContent =
    `🎉 優勝チームは「${sorted[0].name}」！おめでとうございます！🎉`;

  showPhase("results");
}

// ---------- リスタート ----------
function restartGame() {
  state.teams.forEach((t) => (t.score = 0));
  state.quizzes = [];
  state.currentIndex = 0;
  state.answerRevealed = false;
  showPhase("setup");
}

// ---------- ユーティリティ ----------
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
