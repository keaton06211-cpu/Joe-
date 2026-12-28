import { useState, useMemo } from "react";

// 每日單字考試：考某一天新增的單字（預設今天，沒有就考最近一天）。
// 題型混合：漢字→讀音、單字→中文意思、中文→單字，四選一。
// 答錯的字會馬上排進「今日複習」；每次成績存在手機上，也會一起備份。
export const QUIZ_KEY = "joe-tangocho-quiz-v1";
export function loadQuizLog() {
  try { const v = JSON.parse(localStorage.getItem(QUIZ_KEY)); return Array.isArray(v) ? v : []; } catch { return []; }
}

const HAS_KANJI = /[\u4E00-\u9FFF\u3400-\u4DBF々]/;
const shortMeaning = (m) => String(m || "").replace(/（[^）]*）|\([^)]*\)/g, "").split(/[、，,；;]/)[0].trim() || String(m || "").trim();
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

function makeQuestion(w, deck) {
  const types = ["meaning", "word"];
  if (HAS_KANJI.test(w.word) && w.reading && w.reading !== w.word) types.push("reading");
  const type = types[Math.floor(Math.random() * types.length)];
  const field = type === "reading" ? (x) => x.reading : type === "meaning" ? (x) => shortMeaning(x.meaning) : (x) => x.word;
  const answer = field(w);
  const others = deck.filter(x => x.id !== w.id && field(x) && field(x) !== answer && (type !== "reading" || HAS_KANJI.test(x.word)));
  const samePos = shuffle(others.filter(x => x.pos === w.pos));
  const pool = [...samePos, ...shuffle(others.filter(x => x.pos !== w.pos))];
  const choices = [];
  for (const x of pool) { const v = field(x); if (!choices.includes(v)) choices.push(v); if (choices.length === 3) break; }
  return { w, type, answer, choices: shuffle([answer, ...choices]) };
}

const PROMPT = { reading: "這個字怎麼念？", meaning: "這個字是什麼意思？", word: "哪個是這個意思的單字？" };

export default function QuizPanel({ words, dark, T, speak, speaking, addedDateOf, today, quizLog, onFinish }) {
  const dates = useMemo(() => {
    const count = {};
    for (const w of words) { const d = addedDateOf(w); if (d) count[d] = (count[d] || 0) + 1; }
    return Object.keys(count).sort().reverse().slice(0, 7).map(d => ({ d, n: count[d] }));
  }, [words]);
  const [date, setDate] = useState(() => (dates.find(x => x.d === today) || dates[0] || {}).d || "");
  const [qs, setQs] = useState(null);     // questions while a quiz runs
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState(null);
  const [wrong, setWrong] = useState([]);
  const [done, setDone] = useState(false);

  const pool = words.filter(w => addedDateOf(w) === date);
  const last = quizLog.filter(r => r.quizDate === date).slice(-1)[0];

  function start(list) {
    if (list.length === 0) return;
    if (words.length < 4) { alert("單字本至少要有 4 個字才能出選擇題。"); return; }
    setQs(shuffle(list).map(w => makeQuestion(w, words)));
    setIdx(0); setPicked(null); setWrong([]); setDone(false);
  }
  function choose(c) {
    if (picked !== null) return;
    setPicked(c);
    if (c !== qs[idx].answer) setWrong(x => [...x, qs[idx].w]);
  }
  function next() {
    if (idx + 1 < qs.length) { setIdx(idx + 1); setPicked(null); return; }
    setDone(true);
    onFinish({ quizDate: date, total: qs.length, score: qs.length - wrong.length, wrongIds: wrong.map(w => w.id), wrongWords: wrong.map(w => w.word) });
  }

  const pink = dark ? "#F9A8D4" : "#831843";
  const card = { background: dark ? "#1A1A1A" : "#fff", border: `1px solid ${dark ? "#2E2E2E" : "#F9A8D4"}`, borderRadius: 20, padding: 20, boxShadow: `0 8px 32px rgba(0,0,0,${dark ? .25 : .08})` };
  const btn = { background: "#EC4899", color: "#fff", border: "none", borderRadius: 14, padding: "12px 20px", fontSize: 15, cursor: "pointer", fontWeight: 600, fontFamily: "sans-serif" };
  const ghost = { ...btn, background: "none", color: dark ? "#F9A8D4" : "#9D174D", border: "1px solid #F9A8D4" };

  // ── Start screen ──
  if (!qs) return (
    <div style={{ maxWidth: 420, margin: "24px auto 0", fontFamily: "sans-serif" }}>
      <div style={card}>
        <div style={{ fontSize: 17, fontWeight: 700, color: pink, marginBottom: 6 }}>📝 每日單字考試</div>
        {dates.length === 0 ? (
          <p style={{ fontSize: 14, color: T.textSub, lineHeight: 1.7, margin: 0 }}>還沒有標了新增日期的單字。新增單字或每日單字進來之後就可以考。</p>
        ) : (<>
          <p style={{ fontSize: 13, color: T.textSub, margin: "0 0 12px" }}>選一天的新單字來考，每個字出一題四選一，題型會混合讀音、意思和中翻日。</p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
            {dates.map(({ d, n }) => (
              <button key={d} onClick={() => setDate(d)}
                style={{ padding: "6px 12px", borderRadius: 14, fontSize: 12, cursor: "pointer", border: d === date ? "1.5px solid #EC4899" : `1px solid ${dark ? "#444" : "#E5E7EB"}`, background: d === date ? (dark ? "#3D1F2E" : "#FDF2F8") : "none", color: d === date ? pink : T.textSub, fontWeight: d === date ? 700 : 400 }}>
                {d === today ? "今天" : d.slice(5).replace("-", "/")}（{n}）
              </button>
            ))}
          </div>
          {last && <p style={{ fontSize: 12, color: T.textSub, margin: "0 0 12px" }}>上次考這天：{last.score} / {last.total}{last.wrongWords?.length ? `，錯了 ${last.wrongWords.slice(0, 6).join("、")}${last.wrongWords.length > 6 ? "…" : ""}` : "，全對 🎉"}</p>}
          <button onClick={() => start(pool)} style={{ ...btn, width: "100%" }}>開始考試（{pool.length} 題）</button>
        </>)}
      </div>
    </div>
  );

  // ── Result screen ──
  if (done) {
    const score = qs.length - wrong.length;
    return (
      <div style={{ maxWidth: 420, margin: "24px auto 0", fontFamily: "sans-serif" }}>
        <div style={{ ...card, textAlign: "center" }}>
          <div style={{ fontSize: 44 }}>{score === qs.length ? "🎉" : score / qs.length >= .8 ? "👏" : "💪"}</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: T.text, margin: "6px 0" }}>{score} / {qs.length}</div>
          <div style={{ fontSize: 13, color: T.textSub, marginBottom: 14 }}>{wrong.length ? `答錯的 ${wrong.length} 個字已經排進「🔔 今日複習」` : "全部答對！"}</div>
          {wrong.length > 0 && (
            <div style={{ textAlign: "left", display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
              {wrong.map(w => (
                <div key={w.id} style={{ background: dark ? "#2A1A1A" : "#FEF2F2", borderRadius: 10, padding: "8px 12px", fontSize: 14, color: T.text }}>
                  <b lang="ja">{w.word}</b>　<span lang="ja" style={{ color: T.textSub }}>{w.reading}</span>　{shortMeaning(w.meaning)}
                </div>
              ))}
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: wrong.length ? "1fr 1fr" : "1fr", gap: 10 }}>
            {wrong.length > 0 && <button onClick={() => start(wrong)} style={btn}>重考錯的</button>}
            <button onClick={() => setQs(null)} style={ghost}>回考試首頁</button>
          </div>
        </div>
      </div>
    );
  }

  // ── Question ──
  const q = qs[idx];
  const shown = q.type === "word" ? q.w.meaning : q.w.word;
  return (
    <div style={{ maxWidth: 420, margin: "24px auto 0", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <span style={{ fontSize: 12, color: T.textSub }}>{idx + 1} / {qs.length}</span>
        <div style={{ flex: 1, height: 6, background: dark ? "#2E2E2E" : "#F3F4F6", borderRadius: 3, overflow: "hidden" }}>
          <div style={{ width: `${(idx / qs.length) * 100}%`, height: "100%", background: "#EC4899", transition: "width .3s" }} />
        </div>
        <button onClick={() => { if (window.confirm("要中途結束這次考試嗎？成績不會存。")) setQs(null); }} style={{ background: "none", border: "none", fontSize: 12, color: T.textSub, cursor: "pointer" }}>結束</button>
      </div>
      <div style={card}>
        <div style={{ fontSize: 12, color: T.textSub, marginBottom: 10 }}>{PROMPT[q.type]}</div>
        <div lang={q.type === "word" ? undefined : "ja"} style={{ fontSize: q.type === "word" ? 22 : 46, fontWeight: 700, color: T.text, textAlign: "center", margin: "10px 0 18px", lineHeight: 1.3, fontFamily: q.type === "word" ? "sans-serif" : "'Noto Serif JP','Hiragino Mincho ProN',serif" }}>{shown}</div>
        <div style={{ display: "grid", gap: 8 }}>
          {q.choices.map(c => {
            const isAns = c === q.answer, isPick = c === picked;
            const bg = picked === null ? (dark ? "#242424" : "#F9FAFB") : isAns ? (dark ? "#14532D" : "#DCFCE7") : isPick ? (dark ? "#4A1A1A" : "#FEE2E2") : (dark ? "#242424" : "#F9FAFB");
            const bd = picked === null ? (dark ? "#3A3A3A" : "#E5E7EB") : isAns ? "#22C55E" : isPick ? "#EF4444" : (dark ? "#3A3A3A" : "#E5E7EB");
            return (
              <button key={c} lang={q.type === "meaning" ? undefined : "ja"} onClick={() => choose(c)} disabled={picked !== null}
                style={{ textAlign: "left", background: bg, border: `1.5px solid ${bd}`, borderRadius: 12, padding: "12px 14px", fontSize: 16, color: T.text, cursor: picked === null ? "pointer" : "default", fontFamily: q.type === "meaning" ? "sans-serif" : "'Noto Serif JP','Hiragino Mincho ProN',serif" }}>
                {isAns && picked !== null ? "✓ " : isPick && !isAns ? "✗ " : ""}{c}
              </button>
            );
          })}
        </div>
        {picked !== null && (
          <div style={{ marginTop: 14, padding: "10px 12px", borderRadius: 12, background: dark ? "#242424" : "#FDF2F8", fontSize: 14, color: T.text, display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ flex: 1 }}><b lang="ja">{q.w.word}</b>（<span lang="ja">{q.w.reading}</span>）{q.w.meaning}</div>
            <button onClick={() => speak(q.w.word, q.w.reading, q.w.id)} style={{ background: "none", border: "none", fontSize: 18, cursor: "pointer", opacity: speaking === q.w.id ? 1 : .7 }}>🔊</button>
          </div>
        )}
      </div>
      {picked !== null && <button onClick={next} style={{ ...btn, width: "100%", marginTop: 14 }}>{idx + 1 < qs.length ? "下一題" : "看成績"}</button>}
    </div>
  );
}
