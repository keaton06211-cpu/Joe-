import { useState, useRef, useEffect } from "react";
import * as GD from "./googleDrive";
import AskAI from "./AskAI";
import QuizPanel, { QUIZ_KEY, loadQuizLog } from "./Quiz";
import { GQ_DONE_KEY, loadGQDone, mergeGQDone, qKey } from "./GrammarQuiz";
import CardPic, { picOf } from "./CardPic";
import GrammarPanel, { GRAMMAR_KEY, GRAMMAR_IMPORTED_KEY, GRAMMAR_URL, loadGrammar, loadGrammarImported, dailyToGrammar, grammarAsReviewCard, gKey, fixGrammarIds } from "./Grammar";

// ── Constants ────────────────────────────────────────────────────
const JLPT_LEVELS = ["全部","N5","N4","N3","N2","N1"];
const POS_LIST    = ["名詞","動詞","形容詞","副詞","助詞","其他"];
const SRS_INTERVALS = [1,2,4,7,14,30,60];

const LC = {
  N5:{ bg:"#FDF2F8", border:"#F9A8D4", text:"#9D174D", dot:"#EC4899" },
  N4:{ bg:"#FFF7ED", border:"#FCD34D", text:"#92400E", dot:"#F59E0B" },
  N3:{ bg:"#F0FDF4", border:"#86EFAC", text:"#166534", dot:"#22C55E" },
  N2:{ bg:"#EFF6FF", border:"#93C5FD", text:"#1E3A8A", dot:"#3B82F6" },
  N1:{ bg:"#F5F3FF", border:"#C4B5FD", text:"#4C1D95", dot:"#8B5CF6" },
};

const SAMPLE = [
  { id:1, word:"桜", reading:"さくら", accent:[0], pos:"名詞", level:"N5", image:"",
    examples:[
      {ja:"春になると桜が咲きます。",zh:"一到春天，櫻花就會盛開。"},
      {ja:"公園の桜はとてもきれいです。",zh:"公園的櫻花非常美麗。"},
      {ja:"桜の花びらが風に舞っています。",zh:"櫻花花瓣在風中飛舞。"},
    ]},
  { id:2, word:"静か", reading:"しずか", accent:[1], pos:"形容詞", level:"N4", image:"",
    examples:[
      {ja:"この図書館はとても静かです。",zh:"這間圖書館非常安靜。"},
      {ja:"夜の街は静かになります。",zh:"夜晚的街道變得安靜了。"},
      {ja:"静かな場所で勉強したいです。",zh:"我想在安靜的地方讀書。"},
    ]},
  { id:3, word:"頑張る", reading:"がんばる", accent:[3], pos:"動詞", level:"N4", image:"",
    examples:[
      {ja:"試験のために毎日頑張っています。",zh:"為了考試每天都在努力。"},
      {ja:"もう少し頑張ってみてください。",zh:"請再稍微努力看看。"},
      {ja:"彼女はいつも全力で頑張ります。",zh:"她總是全力以赴地努力。"},
    ]},
  { id:4, word:"懐かしい", reading:"なつかしい", accent:[4], pos:"形容詞", level:"N2", image:"",
    examples:[
      {ja:"故郷の味が懐かしい。",zh:"我很懷念故鄉的味道。"},
      {ja:"昔の写真を見て懐かしくなった。",zh:"看著以前的照片，變得很懷念。"},
      {ja:"この歌を聴くと懐かしい気持ちになる。",zh:"聽到這首歌就會湧現懷念的感覺。"},
    ]},
  { id:5, word:"曖昧", reading:"あいまい", accent:[0], pos:"名詞", level:"N1", image:"",
    examples:[
      {ja:"彼の返事は曖昧だった。",zh:"他的回答很模糊。"},
      {ja:"曖昧な表現は誤解を生む。",zh:"模糊的表達會產生誤解。"},
      {ja:"態度が曖昧で困っています。",zh:"態度曖昧不清，令人困擾。"},
    ]},
];

const EMPTY_FORM = {
  word:"", reading:"", accent:"", meaning:"", pos:"名詞", level:"N5", image:"",
  examples:[{ja:"",zh:""},{ja:"",zh:""},{ja:"",zh:""}],
};

// ── Storage ──────────────────────────────────────────────────────
const STORAGE_KEY  = "joe-tangocho-words-v1";
const IMPORTED_KEY = "joe-tangocho-daily-imported-v1";
const DAILY_URL    = "/daily-words.json";
const AUTO_KEY     = "joe-tangocho-auto-backup-v1";   // "off" turns auto backup off
const DARK_KEY     = "joe-tangocho-dark-v1";          // "on" = dark mode
const SYNCED_KEY   = "joe-tangocho-synced-v1";        // set after a backup or restore on this device
const AUTO_DELAY   = 3000;
// Added dates are shown only for words added from this day on (Joe's choice).
const DATES_FROM   = "2026-12-25";
function addedDateOf(w) {
  if (w.createdAt) return w.createdAt;
  if (w.addedDate && w.addedDate >= DATES_FROM) return w.addedDate;
  return "";
}

function loadWords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) { const p = JSON.parse(raw); if (Array.isArray(p)) return p; }
  } catch {}
  return SAMPLE;
}

function loadImported() {
  try { const p = JSON.parse(localStorage.getItem(IMPORTED_KEY)||"[]"); return new Set(Array.isArray(p)?p:[]); }
  catch { return new Set(); }
}

// ── Daily words ──────────────────────────────────────────────────
const POS_MAP = { "名":"名詞", "動":"動詞", "形":"形容詞", "イ形":"形容詞", "ナ形":"形容詞", "副":"副詞", "助":"助詞" };
function mapPos(p) {
  if (!p) return "其他";
  if (POS_LIST.includes(p)) return p;
  return POS_MAP[p.split("・")[0]] || "其他";
}
const wordKey = (w) => `${w.word}|${w.reading}`;

// Pitch accent: [0] → ⓪, [5,0] → ⑤⓪. Accepts an array, a number or "2,1".
function parseAccent(a) {
  if (a===undefined || a===null || a==="") return [];
  const list = Array.isArray(a) ? a : String(a).split(/[,、\s]+/);
  return list.map(x=>parseInt(x,10)).filter(n=>Number.isInteger(n) && n>=0 && n<=20);
}
// Pitch accent drawn as lines along the kana, like NHK/OJAD.
// HIGH_ON_TOP decides which side the high-pitch line sits on.
const HIGH_ON_TOP = true;
const SMALL_KANA = "ゃゅょャュョぁぃぅぇぉァィゥェォゎヮ";
function morae(reading) {
  const out = [];
  for (const ch of reading) {
    if (out.length && SMALL_KANA.includes(ch)) out[out.length-1] += ch; else out.push(ch);
  }
  return out;
}
// n = accent number: 0 flat (low then high to the end), 1 high then low,
// n>1 low, high up to mora n, then low.
function isHigh(n, j) {
  if (n===0) return j>0;
  if (n===1) return j===0;
  return j>0 && j<n;
}
function PitchReading({ reading, accent, color, style }) {
  const acc = parseAccent(accent);
  if (!acc.length) return <span lang="ja" style={style}>{reading}</span>;
  const m = morae(reading);
  const line = `2px solid ${color}`;
  const none = "2px solid transparent";
  return (
    <span lang="ja" style={{...style, display:"inline-flex", flexWrap:"wrap", alignItems:"center"}} title="重音">
      {acc.map((n,i)=>(
        <span key={i} style={{display:"inline-flex", alignItems:"stretch"}}>
          {i>0 && <span style={{margin:"0 6px", opacity:.45}}>/</span>}
          {m.map((k,j)=>{
            const top = isHigh(n,j)===HIGH_ON_TOP;
            const turn = j>0 && isHigh(n,j)!==isHigh(n,j-1);
            const tail = n>0 && n===m.length && j===m.length-1;
            return (
              <span key={j} style={{display:"inline-block", padding:"1px 1px 0", lineHeight:1.25,
                borderTop: top?line:none, borderBottom: top?none:line,
                borderLeft: turn?line:"none", borderRight: tail?line:"none"}}>{k}</span>
            );
          })}
        </span>
      ))}
    </span>
  );
}
function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

// Turns the daily file into new cards, skipping words already in the deck
// or already imported once (so a word deleted on purpose never comes back).
function dailyToCards(data, existing, imported) {
  const today = localDate();
  const have = new Set(existing.map(wordKey));
  const fresh = [], seen = [], patches = {};
  for (const b of (data && Array.isArray(data.batches) ? data.batches : [])) {
    if (!b || !b.date || b.date > today || !Array.isArray(b.words)) continue;
    for (const w of b.words) {
      if (!w || !w.word || !w.reading) continue;
      const key = wordKey(w);
      const accent = parseAccent(w.accent);
      if (accent.length) patches[key] = accent;
      if (imported.has(key) || have.has(key)) { seen.push(key); continue; }
      have.add(key); seen.push(key);
      fresh.push({
        id:`d${b.date}-${w.no ?? fresh.length}`,
        word:w.word, reading:w.reading, accent, meaning:w.meaning||"",
        pos:mapPos(w.pos), posDetail:w.pos||"", level:w.level||b.level||"N2", image:"",
        examples:w.example ? [{ja:w.example, zh:w.exampleMeaning||""}] : [],
        addedDate:b.date, createdAt:localDate(),
      });
    }
  }
  for (const sw of SAMPLE) if (sw.accent) patches[wordKey(sw)] = sw.accent;
  return { fresh, seen, patches };
}

// ── Import by link ───────────────────────────────────────────────
// 兩種連結都會在加入前先跳確認，資料只放在網址 # 後面，不會傳到伺服器：
// 1) 字幕翻譯 app 的生詞本：https://joe-gamma-eight.vercel.app/#import=<base64url JSON>
//    JSON: { v:1, source:"字幕翻譯", words:[{word, reading, meaning, pos, level, example, exampleReading, exampleMeaning}] }
// 2) 單一單字（看得懂的格式）：https://joe-gamma-eight.vercel.app/#add?w=ベテラン&r=べてらん&m=資深的人
//    參數：w 單字（必填）、r 讀音、m 意思、pos 詞性、lv 等級(N1–N5)、
//          ex 例句、exr 例句讀音（平假名）、exm 例句翻譯、src 來源名稱
//    pos=文法 時會加進「文法」分頁（w 當句型，c 是接續方式）
function readImportHash() {
  const hash = window.location.hash || "";
  const m = hash.match(/^#import=([A-Za-z0-9_-]+)$/);
  if (m) {
    try {
      const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
      const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
      const json = new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
      const data = JSON.parse(json);
      return Array.isArray(data?.words) ? data : null;
    } catch { return null; }
  }
  if (/^#add(\?|$)/.test(hash)) {
    try {
      const q = new URLSearchParams(hash.slice(hash.indexOf("?") + 1 || hash.length));
      const g = (k) => (q.get(k) || "").trim();
      if (!g("w")) return null;
      return { v:1, source: g("src") || "歐拉夫", words: [{
        word: g("w"), reading: g("r"), meaning: g("m"), pos: g("pos"), level: g("lv"),
        example: g("ex"), exampleReading: g("exr"), exampleMeaning: g("exm"), connect: g("c"),
      }] };
    } catch { return null; }
  }
  return null;
}
const isImportHash = (h) => /^#(import=|add(\?|$))/.test(h || "");
function importToCards(data, existing) {
  const have = new Set(existing.map(wordKey));
  const today = localDate();
  const fresh = []; let dup = 0;
  (data.words || []).slice(0, 500).forEach((w, i) => {
    if (!w || !w.word) return;
    const card = {
      id: `s${Date.now()}-${i}`,
      word: String(w.word).slice(0, 60), reading: String(w.reading || w.word).slice(0, 60),
      accent: [], meaning: String(w.meaning || "").slice(0, 200),
      pos: mapPos(w.pos), posDetail: String(w.pos || ""),
      level: /^N[1-5]$/.test(w.level) ? w.level : "N2", image: "",
      examples: w.example ? [{ ja: String(w.example).slice(0, 300), zh: String(w.exampleMeaning || "").slice(0, 300),
        ...(w.exampleReading ? { kana: String(w.exampleReading).slice(0, 300) } : {}) }] : [],
      addedDate: today, source: String(data.source || "字幕翻譯").slice(0, 40),
    };
    if (have.has(wordKey(card))) { dup++; return; }
    have.add(wordKey(card)); fresh.push(card);
  });
  return { fresh, dup };
}

// Link entries tagged pos=文法 go to the 文法 tab instead of the word deck.
function importToGrammar(items, existing, source) {
  const have = new Set(existing.map(gKey));
  const today = localDate();
  const fresh = []; let dup = 0;
  items.slice(0, 200).forEach((w, i) => {
    if (!w || !w.word) return;
    const g = {
      id: `gl${Date.now()}-${i}`, kind: "grammar",
      pattern: String(w.word).slice(0, 60), connect: String(w.connect || "").slice(0, 120),
      meaning: String(w.meaning || "").slice(0, 200),
      level: /^N[1-5]$/.test(w.level) ? w.level : "N2",
      examples: w.example ? [{ ja: String(w.example).slice(0, 300), zh: String(w.exampleMeaning || "").slice(0, 300),
        ...(w.exampleReading ? { kana: String(w.exampleReading).slice(0, 300) } : {}) }] : [],
      source: String(source || "").slice(0, 40), addedDate: today, createdAt: today,
    };
    if (have.has(gKey(g))) { dup++; return; }
    have.add(gKey(g)); fresh.push(g);
  });
  return { fresh, dup };
}

// ── SRS helpers ──────────────────────────────────────────────────
function srsStatus(w) {
  if (!w.srs) return "new";
  const now = Date.now();
  if (w.srs.stage >= SRS_INTERVALS.length-1 && now < w.srs.nextReview) return "mastered";
  if (now >= w.srs.nextReview) return "due";
  const d = Math.ceil((w.srs.nextReview - now)/86400000);
  return d <= 1 ? "soon" : "scheduled";
}

function srsBadge(w, dark) {
  const s = srsStatus(w);
  const m = {
    new:      {label:"未學習", bg:dark?"#2A2A2A":"#F3F4F6", color:dark?"#A0A0A0":"#666E7B"},
    due:      {label:"需複習", bg:"#FEF2F2",                color:"#EF4444"},
    soon:     {label:"明天到期",bg:"#FFF7ED",               color:"#F59E0B"},
    scheduled:{label:"複習中", bg:dark?"#1A2A1A":"#F0FDF4", color:"#22C55E"},
    mastered: {label:"已熟悉", bg:dark?"#1A1A2E":"#EFF6FF", color:"#3B82F6"},
  };
  return m[s] || m.new;
}

// result: "remembered" → next stage; "fuzzy" → same stage, back tomorrow; "forgot" → stage 1 (1 day).
// true/false still work as remembered/forgot.
function calcSRS(stage, result) {
  const r = result===true ? "remembered" : result===false ? "forgot" : result;
  if (r==="remembered") {
    const next = Math.min(stage+1, SRS_INTERVALS.length-1);
    return { stage:next, nextReview:Date.now()+SRS_INTERVALS[next]*86400000 };
  }
  if (r==="fuzzy") return { stage, nextReview:Date.now()+86400000 };
  return { stage:0, nextReview:Date.now()+SRS_INTERVALS[0]*86400000 };
}

// ── Icons ────────────────────────────────────────────────────────
function PetalIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
      <ellipse cx="10" cy="6" rx="3" ry="5" fill="#F9A8D4" transform="rotate(0 10 10)" opacity="0.85"/>
      <ellipse cx="10" cy="6" rx="3" ry="5" fill="#F9A8D4" transform="rotate(72 10 10)" opacity="0.75"/>
      <ellipse cx="10" cy="6" rx="3" ry="5" fill="#FBCFE8" transform="rotate(144 10 10)" opacity="0.7"/>
      <ellipse cx="10" cy="6" rx="3" ry="5" fill="#FBCFE8" transform="rotate(216 10 10)" opacity="0.75"/>
      <ellipse cx="10" cy="6" rx="3" ry="5" fill="#F9A8D4" transform="rotate(288 10 10)" opacity="0.8"/>
      <circle cx="10" cy="10" r="2.2" fill="#FDE68A"/>
    </svg>
  );
}

// ── Main App ─────────────────────────────────────────────────────
export default function App() {
  const [words,        setWords]        = useState(loadWords);
  const [tab,          setTab]          = useState("all");
  const [filter,       setFilter]       = useState("全部");
  const [showForm,     setShowForm]     = useState(false);
  const [form,         setForm]         = useState(EMPTY_FORM);
  const [errors,       setErrors]       = useState({});
  const [flipped,      setFlipped]      = useState({});
  const [delConfirm,   setDelConfirm]   = useState(null);
  const [noteEdit,     setNoteEdit]     = useState(null);   // {id, word, text}
  const [grammar,      setGrammar]      = useState(loadGrammar);
  const [quizLog,      setQuizLog]      = useState(loadQuizLog);
  const [gqDone,       setGqDone]       = useState(loadGQDone);   // AI 出題 questions already done
  const [askOpen,      setAskOpen]      = useState(null);   // {item} — item null = general question
  const [toast,        setToast]        = useState(null);
  const [speaking,     setSpeaking]     = useState(null);
  const [dark,         setDark]         = useState(()=>localStorage.getItem(DARK_KEY)==="on");
  const [showQA,       setShowQA]       = useState(false);
  const [driveStatus,  setDriveStatus]  = useState("idle");
  const [googleEmail,  setGoogleEmail]  = useState(GD.signedInEmail);
  const [autoBackup,   setAutoBackup]   = useState(()=>localStorage.getItem(AUTO_KEY)!=="off");
  const [needRelogin,  setNeedRelogin]  = useState(false);
  const autoTimer = useRef(null);
  const [reviewIdx,    setReviewIdx]    = useState(0);
  const [reviewFlip,   setReviewFlip]   = useState(false);
  const nextId = useRef(Math.max(100, ...words.map(w=>typeof w.id==="number"?w.id+1:0)));
  const wordsRef = useRef(words);
  wordsRef.current = words;
  const grammarRef = useRef(grammar);
  grammarRef.current = grammar;
  const quizRef = useRef(quizLog);
  quizRef.current = quizLog;
  const gqRef = useRef(gqDone);
  gqRef.current = gqDone;
  const dailyBusy = useRef(false);

  // ── Persistence ────────────────────────────────────────────────
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(words)); } catch {}
  }, [words]);
  useEffect(() => {
    try { localStorage.setItem(GRAMMAR_KEY, JSON.stringify(grammar)); } catch {}
  }, [grammar]);
  useEffect(() => {
    try { localStorage.setItem(QUIZ_KEY, JSON.stringify(quizLog)); } catch {}
  }, [quizLog]);
  useEffect(() => {
    try { localStorage.setItem(GQ_DONE_KEY, JSON.stringify(gqDone)); } catch {}
  }, [gqDone]);

  // ── Daily words: fetched on open and whenever the app comes back to the front
  useEffect(() => {
    async function pullDaily() {
      if (dailyBusy.current) return;
      dailyBusy.current = true;
      try {
        const r = await fetch(DAILY_URL, { cache:"no-store" });
        if (!r.ok) return;
        const data = await r.json();
        const imported = loadImported();
        const { fresh, seen, patches } = dailyToCards(data, wordsRef.current, imported);
        seen.forEach(k=>imported.add(k));
        try { localStorage.setItem(IMPORTED_KEY, JSON.stringify([...imported])); } catch {}
        // Fill in a missing accent on cards already in the deck (progress untouched).
        if (wordsRef.current.some(w=>!parseAccent(w.accent).length && patches[wordKey(w)])) {
          setWords(p => p.map(w => (!parseAccent(w.accent).length && patches[wordKey(w)]) ? {...w, accent:patches[wordKey(w)]} : w));
        }
        if (fresh.length) {
          setWords(p => {
            const have = new Set(p.map(wordKey));
            return [...fresh.filter(w=>!have.has(wordKey(w))), ...p];
          });
          showToast(`✿ 今天新增了 ${fresh.length} 個單字！`);
          scheduleAutoBackup();
        }
      } catch {
        // offline or file missing: try again next time
      } finally { dailyBusy.current = false; }
    }
    async function pullGrammar() {
      try {
        const r = await fetch(GRAMMAR_URL, { cache:"no-store" });
        if (!r.ok) return;
        const data = await r.json();
        const imported = loadGrammarImported();
        const { fresh, seen, dates } = dailyToGrammar(data, grammarRef.current, imported, localDate());
        seen.forEach(k=>imported.add(k));
        try { localStorage.setItem(GRAMMAR_IMPORTED_KEY, JSON.stringify([...imported])); } catch {}
        // Fix the added date of grammar already on this device (keeps notes and review data).
        const fixDate = (g) => dates[gKey(g)] && g.addedDate !== dates[gKey(g)];
        if (grammarRef.current.some(fixDate)) {
          setGrammar(p => p.map(g => fixDate(g) ? {...g, addedDate:dates[gKey(g)]} : g));
          if (!fresh.length) scheduleAutoBackup();
        }
        if (fresh.length) {
          setGrammar(p => [...fresh.filter(g=>!p.some(x=>x.pattern===g.pattern)), ...p]);
          showToast(`📖 新增了 ${fresh.length} 個文法！`);
          scheduleAutoBackup();
        }
      } catch {}
    }
    pullDaily(); pullGrammar();
    const onVis = () => { if (document.visibilityState==="visible") { pullDaily(); pullGrammar(); } };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // ── Import by link (#import=... or #add?w=...) ─────────────────
  useEffect(() => {
    function handleImportLink() {
      if (!isImportHash(window.location.hash)) return;
      const data = readImportHash();
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      if (!data) { showToast("⚠ 匯入連結讀不到單字"); return; }
      const src = String(data.source || "字幕翻譯").slice(0, 40);
      const isG = (w) => w && String(w.pos || "").trim() === "文法";
      const { fresh, dup } = importToCards({ ...data, words: data.words.filter(w => !isG(w)) }, wordsRef.current);
      const gr = importToGrammar(data.words.filter(isG), grammarRef.current, src);
      const total = fresh.length + gr.fresh.length, dupAll = dup + gr.dup;
      if (!total) { showToast(dupAll ? (dupAll === 1 ? "這個已經在單字本裡了" : `這 ${dupAll} 個已經在單字本裡了`) : "⚠ 沒有可以加入的單字"); return; }
      const lines = [
        ...fresh.map(w => `・${w.word}（${w.reading}）${w.meaning}`),
        ...gr.fresh.map(g => `・📖 ${g.pattern}　${g.meaning}`),
      ];
      const preview = lines.slice(0, 10).join("\n");
      const more = lines.length > 10 ? `\n…還有 ${lines.length - 10} 個` : "";
      const dupLine = dupAll ? `\n（${dupAll} 個已經有了，會跳過）` : "";
      const one = fresh[0] || gr.fresh[0];
      const ex = total === 1 && one.examples[0] ? `\n\n例：${one.examples[0].ja}` : "";
      const what = !gr.fresh.length ? `${total} 個單字` : !fresh.length ? `${total} 個文法` : `${fresh.length} 個單字和 ${gr.fresh.length} 個文法`;
      if (!window.confirm(`要從${src}加入 ${what}嗎？\n\n${preview}${more}${ex}${dupLine}`)) return;
      if (fresh.length) setWords(p => {
        const have = new Set(p.map(wordKey));
        return [...fresh.filter(w => !have.has(wordKey(w))), ...p];
      });
      if (gr.fresh.length) setGrammar(p => {
        const have = new Set(p.map(gKey));
        return [...gr.fresh.filter(g => !have.has(gKey(g))), ...p];
      });
      showToast(`✿ 從${src}加入了 ${what}！`);
      scheduleAutoBackup();
    }
    handleImportLink();
    // 單字本已經開著時點連結，瀏覽器只會改 # 不會重新載入
    window.addEventListener("hashchange", handleImportLink);
    return () => window.removeEventListener("hashchange", handleImportLink);
  }, []);

  // ── Theme ──────────────────────────────────────────────────────
  useEffect(() => { localStorage.setItem(DARK_KEY, dark?"on":"off"); }, [dark]);
  const T = dark ? {
    bg:"#0F0F0F", surface:"#1A1A1A", border:"#2E2E2E",
    text:"#F5F5F5", textSub:"#A0A0A0", textMuted:"#8F8F8F",
    headerBg:"rgba(15,15,15,.92)", modalBg:"#1A1A1A",
  } : {
    bg:"linear-gradient(135deg,#FDF2F8 0%,#EFF6FF 50%,#F0FDF4 100%)",
    surface:"rgba(255,255,255,.97)", border:"#F9A8D4",
    text:"#1F2937", textSub:"#4B5563", textMuted:"#666E7B",
    headerBg:"rgba(255,255,255,.75)", modalBg:"#fff",
  };

  // ── Helpers ────────────────────────────────────────────────────
  const showToast = (msg) => { setToast(msg); setTimeout(()=>setToast(null),2400); };

  function speak(word, reading, id) {
    if (!window.speechSynthesis) { showToast("⚠ 不支援語音"); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(reading||word);
    u.lang="ja-JP"; u.rate=0.85; u.pitch=1.05;
    const v = window.speechSynthesis.getVoices().find(x=>x.lang.startsWith("ja"));
    if (v) u.voice=v;
    u.onstart=()=>setSpeaking(id); u.onend=()=>setSpeaking(null); u.onerror=()=>setSpeaking(null);
    window.speechSynthesis.speak(u);
  }

  function speakText(text) {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang="ja-JP"; u.rate=0.85; u.pitch=1.05;
    const v = window.speechSynthesis.getVoices().find(x=>x.lang.startsWith("ja"));
    if (v) u.voice=v;
    window.speechSynthesis.speak(u);
  }

  const filtered = filter==="全部" ? words : words.filter(w=>w.level===filter);
  const todayStr = localDate();
  const todayWords = words.filter(w=>addedDateOf(w)===todayStr);
  const shown = tab==="today" ? todayWords : filtered;
  const isDue = (w) => { const s=srsStatus(w); return s==="due"||s==="new"; };
  const dueWords = [...words.filter(isDue), ...grammar.filter(isDue).map(grammarAsReviewCard)];

  // ── CRUD ───────────────────────────────────────────────────────
  function validate() {
    const e={};
    if (!form.word.trim()) e.word="請輸入單字";
    if (!form.reading.trim()) e.reading="請輸入讀音";
    if (!form.examples[0].ja.trim()) e.ex0ja="請輸入第一句例句";
    if (!form.examples[0].zh.trim()) e.ex0zh="請輸入第一句翻譯";
    setErrors(e);
    return Object.keys(e).length===0;
  }

  function handleAdd() {
    if (!validate()) return;
    const filled = form.examples.filter(e=>e.ja.trim());
    setWords(p=>[{...form, accent:parseAccent(form.accent), id:nextId.current++, examples:filled, createdAt:localDate()},...p]);
    setForm(EMPTY_FORM); setShowForm(false); setErrors({});
    showToast("✿ 單字新增成功！");
    scheduleAutoBackup();
  }

  function saveNote() {
    if (!noteEdit) return;
    const text = noteEdit.text.trim();
    setWords(p=>p.map(w=>w.id===noteEdit.id ? {...w, note:text} : w));
    setNoteEdit(null);
    showToast(text ? "📝 注記已儲存" : "已清除注記");
    scheduleAutoBackup();
  }

  // Card image picked by CardPic (saved on the card, not backed up on its own).
  function updateWord(id, patch) {
    setWords(p=>p.map(w=>w.id===id ? {...w, ...patch} : w));
  }

  // 問 AI's answer → appended to that word's or grammar card's note.
  function saveAiNote(item, text) {
    const add = (n) => (n ? n + "\n\n" : "") + "💬 " + text.trim();
    if (item.kind==="grammar") setGrammar(p=>p.map(g=>g.id===item.id ? {...g, note:add(g.note)} : g));
    else setWords(p=>p.map(w=>w.id===item.id ? {...w, note:add(w.note)} : w));
    showToast("📝 已存進注記");
    scheduleAutoBackup();
  }
  const askWord = (w) => setAskOpen({ item:{ kind:"word", id:w.id, word:w.word, reading:w.reading, meaning:w.meaning, pos:w.posDetail||w.pos } });
  const askGrammar = (g) => setAskOpen({ item:{ kind:"grammar", id:g.id, word:g.pattern, reading:g.connect, meaning:g.meaning } });

  // Daily quiz finished: save the score, and put wrong words back into today's review.
  function handleGQAnswered(q) {
    setGqDone(p => mergeGQDone(p, [{ k:qKey(q.full), s:String(q.full).slice(0,100), p:q.pattern, at:new Date().toISOString() }]));
    scheduleAutoBackup();
  }

  function handleQuizFinish(r) {
    setQuizLog(p => [...p, { ...r, at: new Date().toISOString() }].slice(-200));
    if (r.wrongIds.length) {
      const wrong = new Set(r.wrongIds);
      setWords(p => p.map(w => wrong.has(w.id) ? { ...w, srs:{ stage:0, nextReview:Date.now(), lastReview:w.srs?.lastReview || null } } : w));
    }
    scheduleAutoBackup();
  }

  function handleDelete(id) {
    setWords(p=>p.filter(w=>w.id!==id));
    setDelConfirm(null); showToast("已刪除單字");
    scheduleAutoBackup();
  }

  function updateEx(idx, field, val) {
    setForm(f=>({...f, examples:f.examples.map((e,i)=>i===idx?{...e,[field]:val}:e)}));
  }

  // ── SRS ────────────────────────────────────────────────────────
  function handleReviewAnswer(wordId, result) {
    const step = (w) => {
      if (w.id!==wordId) return w;
      const cur = w.srs?w.srs.stage:0;
      const {stage,nextReview} = calcSRS(cur, result);
      return {...w, srs:{stage, nextReview, lastReview:Date.now()}};
    };
    if (String(wordId).startsWith("g")) setGrammar(p=>p.map(step));
    else setWords(p=>p.map(step));
    setReviewFlip(false);
    setReviewIdx(i=>i+1);
    const r = result===true ? "remembered" : result===false ? "forgot" : result;
    const list = String(wordId).startsWith("g") ? grammarRef.current : wordsRef.current;
    const cur = list.find(w=>w.id===wordId)?.srs?.stage ?? 0;
    if (r==="remembered") { const n=Math.min(cur+1,SRS_INTERVALS.length-1); showToast(`✓ 記得！${SRS_INTERVALS[n]} 天後再複習 🎉`); }
    else if (r==="fuzzy") showToast(`〜 模糊：維持第 ${cur+1} 級，明天再看一次`);
    else showToast("✗ 忘了：回到第 1 級，明天再複習 💪");
  }

  // ── Drive ──────────────────────────────────────────────────────
  function goSignIn(action) {
    if (!GD.isConfigured()) { showToast("⚠ 尚未設定 Google 登入"); return; }
    GD.startSignIn(action);
  }

  async function handleBackup() {
    setDriveStatus("saving");
    try {
      await GD.backupToDrive({version:1,savedAt:new Date().toISOString(),words:wordsRef.current,grammar:grammarRef.current,quizLog:quizRef.current,grammarQuizDone:gqRef.current});
      localStorage.setItem(SYNCED_KEY, String(Date.now()));
      setNeedRelogin(false);
      showToast("☁ 已備份到 Google 雲端硬碟！");
    } catch (e) {
      if (GD.needsSignIn(e)) { goSignIn("backup"); return; }
      showToast("⚠ 備份失敗");
    }
    finally { setTimeout(()=>setDriveStatus("idle"),2500); }
  }

  async function handleRestore(skipConfirm=false) {
    setDriveStatus("restoring");
    try {
      const parsed = await GD.restoreFromDrive();
      if (!parsed) { showToast("⚠ 雲端硬碟裡還沒有備份"); return; }
      if (!parsed.words || !Array.isArray(parsed.words)) throw new Error();
      const when = parsed.savedAt ? new Date(parsed.savedAt).toLocaleString("zh-TW") : "";
      const gCount = Array.isArray(parsed.grammar) ? parsed.grammar.length : 0;
      if (!skipConfirm && !window.confirm(`要用雲端備份（${parsed.words.length} 個單字${gCount?`、${gCount} 個文法`:""}${when?"，"+when:""}）取代目前的單字本嗎？`)) return;
      setWords(parsed.words);
      if (Array.isArray(parsed.grammar)) setGrammar(fixGrammarIds(parsed.grammar));
      if (Array.isArray(parsed.quizLog)) setQuizLog(parsed.quizLog);
      if (Array.isArray(parsed.grammarQuizDone)) setGqDone(p => mergeGQDone(p, parsed.grammarQuizDone));
      localStorage.setItem(SYNCED_KEY, String(Date.now()));
      showToast(`☁ 已還原 ${parsed.words.length} 個單字！`);
    } catch (e) {
      if (GD.needsSignIn(e)) { goSignIn("restore"); return; }
      showToast("⚠ 還原失敗");
    }
    finally { setTimeout(()=>setDriveStatus("idle"),2500); }
  }

  // ── Auto backup ────────────────────────────────────────────────
  // About 3 s after words are added or deleted, save to Drive in the background.
  // Only on a device that has backed up or restored once, so a new phone with an
  // empty deck never overwrites the backup in Drive.
  function scheduleAutoBackup() {
    if (localStorage.getItem(AUTO_KEY)==="off" || !GD.isConfigured()) return;
    if (!localStorage.getItem(SYNCED_KEY)) return;
    clearTimeout(autoTimer.current);
    autoTimer.current = setTimeout(runAutoBackup, AUTO_DELAY);
  }

  async function runAutoBackup() {
    if (!GD.signedInEmail()) { setNeedRelogin(true); return; }
    try {
      await GD.backupToDrive({version:1,savedAt:new Date().toISOString(),words:wordsRef.current,grammar:grammarRef.current,quizLog:quizRef.current,grammarQuizDone:gqRef.current});
      localStorage.setItem(SYNCED_KEY, String(Date.now()));
      setNeedRelogin(false);
      showToast("☁ 已自動備份");
    } catch (e) {
      if (GD.needsSignIn(e)) { setNeedRelogin(true); setGoogleEmail(null); return; }
      showToast("⚠ 自動備份失敗，下次新增時會再試");
    }
  }

  function toggleAutoBackup() {
    const next = !autoBackup;
    localStorage.setItem(AUTO_KEY, next?"on":"off");
    setAutoBackup(next);
    if (!next) { clearTimeout(autoTimer.current); setNeedRelogin(false); }
    showToast(next?"已開啟自動備份":"已關閉自動備份");
  }

  function handleGoogleButton() {
    if (googleEmail) {
      if (window.confirm(`要登出 Google（${googleEmail}）嗎？`)) { GD.signOut(); setGoogleEmail(null); showToast("已登出 Google"); }
    } else goSignIn("login");
  }

  // Coming back from Google's sign-in page: finish sign-in, then continue what was asked.
  useEffect(() => {
    GD.handleRedirect().then(res => {
      if (!res) return;
      if (!res.ok) { showToast(res.error==="access_denied"?"已取消 Google 登入":"⚠ Google 登入失敗"); return; }
      setGoogleEmail(GD.signedInEmail());
      if (res.action==="backup") handleBackup();
      else if (res.action==="restore") handleRestore();
      else showToast("✓ 已登入 Google");
    });
  }, []);

  // ── Render ─────────────────────────────────────────────────────
  const CSS = `
    @keyframes pulse{from{transform:scale(1);opacity:.7}to{transform:scale(1.35);opacity:1}}
    .fc{perspective:1000px;cursor:pointer;}
    .fi{position:relative;width:100%;transition:transform .55s cubic-bezier(.45,.05,.55,.95);transform-style:preserve-3d;}
    .fi.flipped{transform:rotateY(180deg);}
    .ff{position:absolute;width:100%;height:100%;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:20px;overflow:hidden;box-sizing:border-box;}
    .fb{transform:rotateY(180deg);}
    .fc:hover .fi:not(.flipped){transform:rotateY(8deg);}
    .fc:hover .fi.flipped{transform:rotateY(172deg);}
    .db{opacity:0;transition:opacity .2s;}
    .fc:hover .db{opacity:1;}
    .es::-webkit-scrollbar{width:3px;}
    .es::-webkit-scrollbar-thumb{background:rgba(128,128,128,.3);border-radius:3px;}
  `;

  return (
    <div style={{fontFamily:"'Noto Serif JP','Hiragino Mincho ProN',serif",minHeight:"100vh",background:T.bg,padding:"0 0 60px",transition:"background .3s"}}>
      <style>{CSS}</style>

      {/* Auto backup needs Google sign-in again */}
      {needRelogin && autoBackup && (
        <div style={{position:"fixed",bottom:20,left:"50%",transform:"translateX(-50%)",background:T.modalBg,border:"1px solid #93C5FD",borderRadius:18,padding:"10px 14px",fontSize:13,color:dark?"#93C5FD":"#1E3A8A",boxShadow:"0 4px 24px rgba(59,130,246,.15)",zIndex:998,fontFamily:"sans-serif",display:"flex",gap:10,alignItems:"center",maxWidth:"92vw"}}>
          <span>Google 登入過期了，自動備份還沒存</span>
          <button onClick={()=>goSignIn("backup")} style={{background:"#3B82F6",color:"#fff",border:"none",borderRadius:10,padding:"6px 12px",fontSize:12,cursor:"pointer",whiteSpace:"nowrap"}}>重新登入</button>
          <button onClick={()=>setNeedRelogin(false)} style={{background:"none",border:"none",color:"inherit",cursor:"pointer",fontSize:14}}>✕</button>
        </div>
      )}

      {/* Note editor */}
      {noteEdit && (
        <div onClick={()=>setNoteEdit(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.35)",zIndex:997,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{background:T.modalBg,borderRadius:20,padding:18,width:"100%",maxWidth:380,boxShadow:"0 8px 32px rgba(0,0,0,.2)",fontFamily:"sans-serif"}}>
            <div style={{fontSize:15,fontWeight:700,color:dark?"#F9A8D4":"#831843",marginBottom:10}}>📝 {noteEdit.word} 的注記</div>
            <textarea autoFocus value={noteEdit.text} onChange={e=>setNoteEdit(n=>({...n,text:e.target.value}))} rows={5}
              placeholder="例如：容易和○○搞混、在哪裡看到的、自己的例句…"
              style={{width:"100%",boxSizing:"border-box",borderRadius:12,border:`1px solid ${dark?"#444":"#F9A8D4"}`,padding:10,fontSize:14,background:dark?"#111":"#fff",color:T.text,resize:"vertical",fontFamily:"sans-serif"}}/>
            <div style={{display:"flex",gap:8,marginTop:12,justifyContent:"flex-end"}}>
              <button onClick={()=>setNoteEdit(null)} style={{background:"none",border:`1px solid ${dark?"#444":"#E5E7EB"}`,borderRadius:12,padding:"8px 16px",fontSize:13,cursor:"pointer",color:T.textSub}}>取消</button>
              <button onClick={saveNote} style={{background:"#EC4899",color:"#fff",border:"none",borderRadius:12,padding:"8px 16px",fontSize:13,cursor:"pointer",fontWeight:600}}>儲存</button>
            </div>
          </div>
        </div>
      )}

      {/* Ask AI */}
      {askOpen && (
        <AskAI item={askOpen.item} dark={dark} T={T} onClose={()=>setAskOpen(null)}
          onSaveNote={askOpen.item ? (text)=>saveAiNote(askOpen.item, text) : null}/>
      )}

      {/* Toast */}
      {toast && (
        <div style={{position:"fixed",top:24,left:"50%",transform:"translateX(-50%)",background:T.modalBg,border:"1px solid #F9A8D4",borderRadius:24,padding:"10px 24px",fontSize:14,color:"#9D174D",boxShadow:"0 4px 24px rgba(236,72,153,.15)",zIndex:999,fontFamily:"sans-serif",whiteSpace:"nowrap"}}>
          {toast}
        </div>
      )}

      {/* QA Modal */}
      {showQA && (
        <div onClick={()=>setShowQA(false)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.55)",zIndex:200,display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div onClick={e=>e.stopPropagation()} style={{background:T.modalBg,borderRadius:24,width:"100%",maxWidth:520,maxHeight:"80vh",overflowY:"auto",boxShadow:"0 20px 60px rgba(0,0,0,.3)",fontFamily:"sans-serif"}}>
            <div style={{position:"sticky",top:0,background:dark?"#242424":"linear-gradient(135deg,#FDF2F8,#F5F3FF)",padding:"18px 20px 14px",borderBottom:`1px solid ${dark?"#333":"#F3E8FF"}`,display:"flex",alignItems:"center",justifyContent:"space-between",borderRadius:"24px 24px 0 0"}}>
              <div>
                <h2 style={{fontSize:16,fontWeight:700,color:dark?"#C4B5FD":"#4C1D95",margin:0}}>❓ 使用說明 Q&A</h2>
                <p style={{fontSize:11,color:"#A78BFA",margin:"3px 0 0"}}>Joeの日本語単語帳 操作指南</p>
              </div>
              <button onClick={()=>setShowQA(false)} style={{background:"none",border:"none",fontSize:20,cursor:"pointer",color:T.textSub}}>✕</button>
            </div>
            <div style={{padding:"18px 20px 28px",display:"flex",flexDirection:"column",gap:14}}>
              {[
                {cat:"基本操作",color:"#EC4899",bg:dark?"#2A1A1E":"#FDF2F8",border:dark?"#4A2A3A":"#F9A8D4",items:[
                  {q:"如何新增單字？",a:"點擊右上角「+ 新增單字」，填寫單字、讀音（必填）、詞性、等級及例句，按「儲存單字」完成。"},
                  {q:"如何查看例句？",a:"點擊卡片翻面，背面顯示例句與中文翻譯。再次點擊翻回正面。"},
                  {q:"如何刪除單字？",a:"滑鼠移到卡片右上角出現「✕」，點擊確認刪除。"},
                ]},
                {cat:"語音朗讀",color:"#F59E0B",bg:dark?"#2A1E0A":"#FFF7ED",border:dark?"#4A3A1A":"#FCD34D",items:[
                  {q:"如何朗讀單字？",a:"點擊卡片正面單字旁的「🔊」圖示即可朗讀假名讀音。"},
                  {q:"如何朗讀例句？",a:"翻到卡片背面，每句例句右側有「🔊」按鈕。"},
                ]},
                {cat:"🔔 遺忘曲線複習",color:"#EC4899",bg:dark?"#2A1A1E":"#FDF2F8",border:dark?"#4A2A3A":"#F9A8D4",items:[
                  {q:"遺忘曲線是什麼？",a:"基於 Ebbinghaus 遺忘曲線，系統自動安排複習時間：1→2→4→7→14→30→60 天遞增。按「✓ 記得」升一級；「〜 模糊」維持同一級、明天再出現一次；「✗ 忘了」回到第 1 級、明天再複習。"},
                  {q:"如何使用今日複習？",a:"點擊上方「🔔 今日複習」分頁，看到單字後點「翻面看答案」，再按「✗ 忘了」「〜 模糊」或「✓ 記得」給予回饋。"},
                  {q:"卡片上的狀態標籤是什麼意思？",a:"未學習＝從未複習；需複習＝已到期；明天到期＝明天需複習；複習中＝已安排未來日期；已熟悉＝通過最高等級。"},
                ]},
                {cat:"📅 每日單字",color:"#22C55E",bg:dark?"#0A1F12":"#F0FDF4",border:dark?"#1A4A2A":"#86EFAC",items:[
                  {q:"每日單字怎麼來？",a:"每天打開 App 時，會自動加入當天準備好的新單字，放在單字本最前面，並出現在「今日複習」。"},
                  {q:"注記和新增日期在哪裡？",a:"單字卡正面右下角按「📝 加注記」可以寫自己的筆記，正反面都會顯示，也會一起自動備份。卡片下方會顯示新增日期，從 2026-12-25 開始加入的單字才有日期。"},
                  {q:"怎麼練手寫？",a:"點上方「✍ 手寫」，看讀音和中文意思，用手指在框裡寫出漢字，按「對答案」會給形狀相似度分數（0 到 100），並把正確寫法疊在你寫的字上，再自己按寫對或寫錯。分數只比對形狀，不判斷筆順，全部在手機上計算。「描字模式」會先顯示淡淡的字讓你照著描。手寫練習不會改變複習進度。"},
                  {q:"怎麼用錄音模式？",a:"在「今日複習」按「🎤 唸唸看」念出單字，App 會用瀏覽器的語音辨識判斷念的是不是這個字，也可以按「▶ 我的錄音」聽自己的聲音，再跟 🔊 標準音比較。語音辨識聽不出重音高低；同音字（例如 応える／答える）可能被判錯。"},
                  {q:"讀音上的線條是什麼？",a:"是重音（アクセント）：線條在上面的假名念高音，在下面的念低音，直線轉折的地方就是音調升降。有兩組讀音代表兩種念法都可以。"},
                  {q:"會不會重複或洗掉進度？",a:"不會。已經有的單字會跳過，複習進度照常保留；刪掉的每日單字也不會再被加回來。"},
                ]},
                {cat:"💬 問 AI・圖片・文法",color:"#8B5CF6",bg:dark?"#1E1A2A":"#F5F3FF",border:dark?"#3A2A5A":"#C4B5FD",items:[
                  {q:"怎麼問 AI？",a:"單字卡正面按「💬 問 AI」，AI 會知道你在問哪個字，可以點「用法和例句」「和近義詞的差別」等按鈕，或自己打問題。覺得有用的回答按「📝 存進注記」就會存到這張卡的注記。單字本上方的「💬 問 AI」可以問任何日文問題。AI 用 Google Gemini 的免費額度，問太多時會請你等一下再問。"},
                  {q:"卡片背面的圖片是哪來的？",a:"第一次翻到背面時，App 會到 Wikimedia Commons（維基共享資源，免費、不用金鑰）找和這個字相關的照片，找到後存在卡片上。按「換一張」看下一張，按「隱藏」就不顯示。比較抽象、拍不出來的字（例如 気を抜く）不會配圖。自己上傳的圖片會優先顯示。圖片下方會標示作者和授權，點一下可以看圖片的出處頁。"},
                  {q:"今日新增在哪裡看？",a:"點上方「🌱 今日新增」，只會顯示今天新增的單字，卡片和單字本一樣可以翻面、朗讀、問 AI、加注記。按「📝 考今天的字」可以直接考這些字。"},
                  {q:"每日單字考試怎麼用？",a:"點上方「📝 考試」，預設考今天新增的單字（今天沒有就考最近一天，也可以點別的日期）。每個字出一題四選一，題型會混合：漢字選讀音、單字選中文意思、中文選單字。答完會顯示正確答案，可以按 🔊 聽讀音。考完會顯示分數，答錯的字會馬上排進「🔔 今日複習」，也可以按「重考錯的」。每次成績都會存下來，並一起備份到 Google 雲端硬碟。"},
                  {q:"文法怎麼用？",a:"點上方「📖 文法」，每張文法卡有句型、接續方式、中文意思和例句，點一下展開，可以朗讀例句、問 AI、加注記。卡片下方會顯示新增日期。按「🎯 AI 出題」可以選等級、範圍、題型和題數，AI 只用你有的文法出排序題和選擇題，答完馬上看對錯和解說，答錯的會排進「🔔 今日複習」，也可以重做錯的。做過的題目會記下來，不會再出現。到期的文法會和單字一起出現在「🔔 今日複習」。文法也會一起備份到 Google 雲端硬碟。"},
                ]},
                {cat:"☁ 備份還原",color:"#3B82F6",bg:dark?"#0A1A2A":"#EFF6FF",border:dark?"#1A3A5A":"#93C5FD",items:[
                  {q:"如何備份？",a:"先點「G 登入 Google」，再點「☁ 備份」，資料會存到 Google 雲端硬碟的 joe_tangocho_backup.json。之後每次備份都會更新同一個檔案。"},
                  {q:"自動備份怎麼運作？",a:"新增或刪除單字、或 App 自動加入每日單字後，大約 3 秒會自動存到 Google 雲端硬碟。這支手機要先手動按過一次「☁ 備份」或「↓ 還原」才會開始自動備份。Google 登入大約一小時會過期，過期時下方會跳出「重新登入」。可以用「⟳ 自動備份」開關。"},
                  {q:"如何換手機同步？",a:"舊機按「☁ 備份」→ 新機登入同一個 Google 帳號 → 按「↓ 還原」。"},
                ]},
              ].map(sec=>(
                <div key={sec.cat}>
                  <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
                    <div style={{width:3,height:16,background:sec.color,borderRadius:2}}/>
                    <span style={{fontSize:13,fontWeight:700,color:sec.color}}>{sec.cat}</span>
                  </div>
                  <div style={{display:"flex",flexDirection:"column",gap:7}}>
                    {sec.items.map((item,i)=>(
                      <QAItem key={i} q={item.q} a={item.a} color={sec.color} bg={sec.bg} border={sec.border} dark={dark}/>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header style={{background:T.headerBg,backdropFilter:"blur(12px)",borderBottom:`1px solid ${dark?"#2E2E2E":"rgba(249,168,212,.3)"}`,padding:"14px 0",position:"sticky",top:0,zIndex:10,transition:"background .3s"}}>
        <div style={{maxWidth:900,margin:"0 auto",padding:"0 16px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <PetalIcon/>
            <div>
              <h1 style={{fontSize:18,fontWeight:700,color:dark?"#F9A8D4":"#831843",margin:0,letterSpacing:2}}>Joeの日本語単語帳</h1>
              <p style={{fontSize:10,color:"#F472B6",margin:0,fontFamily:"sans-serif"}}>JLPT 單字練習</p>
            </div>
          </div>
          <div style={{display:"flex",gap:6,alignItems:"center",flexShrink:0,flexWrap:"wrap"}}>
            <button onClick={()=>setDark(d=>!d)}
              style={{background:dark?"#2E2E2E":"#F3F4F6",border:`1px solid ${dark?"#444":"#E5E7EB"}`,borderRadius:18,padding:"6px 12px",fontSize:12,cursor:"pointer",color:dark?"#F5F5F5":"#374151",fontFamily:"sans-serif"}}>
              {dark?"☀ 亮色":"🌙 暗色"}
            </button>
            <button onClick={handleGoogleButton}
              style={{background:dark?"#2E2E2E":"#fff",border:`1px solid ${dark?"#444":"#E5E7EB"}`,borderRadius:14,padding:"6px 12px",fontSize:12,cursor:"pointer",color:dark?"#F5F5F5":"#374151",fontFamily:"sans-serif",maxWidth:170,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
              {googleEmail?`G ${googleEmail}`:"G 登入 Google"}
            </button>
            <button onClick={handleBackup} disabled={driveStatus!=="idle"}
              style={{background:dark?"#1E3A5F":"#fff",border:"1px solid #93C5FD",borderRadius:14,padding:"6px 12px",fontSize:12,cursor:"pointer",color:dark?"#93C5FD":"#1E3A8A",fontFamily:"sans-serif",opacity:driveStatus==="saving"?.6:1}}>
              ☁ {driveStatus==="saving"?"備份中…":"備份"}
            </button>
            <button onClick={()=>handleRestore()} disabled={driveStatus!=="idle"}
              style={{background:dark?"#14532D":"#fff",border:"1px solid #86EFAC",borderRadius:14,padding:"6px 12px",fontSize:12,cursor:"pointer",color:dark?"#86EFAC":"#166534",fontFamily:"sans-serif",opacity:driveStatus==="restoring"?.6:1}}>
              ↓ {driveStatus==="restoring"?"還原中…":"還原"}
            </button>
            <button onClick={toggleAutoBackup}
              style={{background:dark?"#2E2E2E":"#fff",border:`1px solid ${autoBackup?"#93C5FD":(dark?"#444":"#E5E7EB")}`,borderRadius:14,padding:"6px 12px",fontSize:12,cursor:"pointer",color:autoBackup?(dark?"#93C5FD":"#1E3A8A"):(dark?"#A0A0A0":"#666E7B"),fontFamily:"sans-serif"}}>
              ⟳ 自動備份：{autoBackup?"開":"關"}
            </button>
            <button onClick={()=>setShowQA(true)}
              style={{background:dark?"#2E2E2E":"#fff",border:"1px solid #C4B5FD",borderRadius:14,padding:"6px 12px",fontSize:12,cursor:"pointer",color:dark?"#C4B5FD":"#4C1D95",fontFamily:"sans-serif"}}>
              ？ 說明
            </button>
            <button onClick={()=>{setShowForm(s=>!s);setErrors({});setForm(EMPTY_FORM);}}
              style={{background:showForm?dark?"#3D1F2E":"#FCE7F3":"#EC4899",color:showForm?dark?"#F9A8D4":"#9D174D":"#fff",border:showForm?"1px solid #F9A8D4":"none",borderRadius:16,padding:"7px 14px",fontSize:12,cursor:"pointer",fontFamily:"sans-serif",fontWeight:600}}>
              {showForm?"✕ 取消":"+ 新增"}
            </button>
          </div>
        </div>
      </header>

      <div style={{maxWidth:900,margin:"0 auto",padding:"0 16px"}}>

        {/* Add Form */}
        {showForm && (
          <div style={{background:T.surface,border:`1px solid ${dark?"#3A3A3A":"#F9A8D4"}`,borderRadius:20,padding:"24px",marginTop:20,boxShadow:`0 8px 32px rgba(0,0,0,${dark?.2:.07})`}}>
            <h2 style={{fontSize:15,color:dark?"#F9A8D4":"#831843",fontWeight:700,margin:"0 0 18px",letterSpacing:1}}>✿ 新增單字</h2>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginBottom:16}}>
              <Field label="單字 *" error={errors.word} dark={dark}>
                <input value={form.word} onChange={e=>setForm(f=>({...f,word:e.target.value}))} placeholder="例：桜" style={IS(errors.word,dark)}/>
              </Field>
              <Field label="讀音 *" error={errors.reading} dark={dark}>
                <input value={form.reading} onChange={e=>setForm(f=>({...f,reading:e.target.value}))} placeholder="例：さくら" style={IS(errors.reading,dark)}/>
              </Field>
              <div style={{gridColumn:"1 / -1"}}>
                <Field label="中文意思" dark={dark}>
                  <input value={form.meaning} onChange={e=>setForm(f=>({...f,meaning:e.target.value}))} placeholder="例：櫻花（選填）" style={IS(false,dark)}/>
                </Field>
              </div>
              <div style={{gridColumn:"1 / -1"}}>
                <Field label="重音（數字）" dark={dark}>
                  <input value={form.accent} onChange={e=>setForm(f=>({...f,accent:e.target.value}))} placeholder="例：0，兩種讀法寫 2,1（選填）" inputMode="numeric" style={IS(false,dark)}/>
                </Field>
              </div>
              <Field label="詞性" dark={dark}>
                <select value={form.pos} onChange={e=>setForm(f=>({...f,pos:e.target.value}))} style={IS(false,dark)}>
                  {POS_LIST.map(p=><option key={p}>{p}</option>)}
                </select>
              </Field>
              <Field label="JLPT 等級" dark={dark}>
                <select value={form.level} onChange={e=>setForm(f=>({...f,level:e.target.value}))} style={IS(false,dark)}>
                  {["N5","N4","N3","N2","N1"].map(l=><option key={l}>{l}</option>)}
                </select>
              </Field>
            </div>
            <div style={{borderTop:`1px solid ${dark?"#2E2E2E":"#FDF2F8"}`,paddingTop:14}}>
              <p style={{fontSize:11,color:T.textSub,fontFamily:"sans-serif",margin:"0 0 12px"}}>例句（第一句必填）</p>
              {form.examples.map((ex,i)=>(
                <div key={i} style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:10}}>
                  <Field label={`例句 ${i+1}${i===0?" *":""}`} error={i===0?errors.ex0ja:null} dark={dark}>
                    <input value={ex.ja} onChange={e=>updateEx(i,"ja",e.target.value)} placeholder={i===0?"例：春になると桜が咲きます。":"（選填）"} style={IS(i===0&&errors.ex0ja,dark)}/>
                  </Field>
                  <Field label={`翻譯 ${i+1}${i===0?" *":""}`} error={i===0?errors.ex0zh:null} dark={dark}>
                    <input value={ex.zh} onChange={e=>updateEx(i,"zh",e.target.value)} placeholder={i===0?"例：一到春天，櫻花就會盛開。":"（選填）"} style={IS(i===0&&errors.ex0zh,dark)}/>
                  </Field>
                </div>
              ))}
            </div>
            {/* Image upload */}
            <div style={{borderTop:`1px solid ${dark?"#2E2E2E":"#FDF2F8"}`,paddingTop:14,marginTop:4}}>
              <p style={{fontSize:11,color:T.textSub,fontFamily:"sans-serif",margin:"0 0 10px"}}>圖片（選填）</p>
              {form.image ? (
                <div style={{position:"relative",display:"inline-block",width:"100%"}}>
                  <img src={form.image} alt="preview" style={{width:"100%",maxHeight:150,objectFit:"cover",borderRadius:12,border:"1px solid #F9A8D4"}}/>
                  <button onClick={()=>setForm(f=>({...f,image:""}))} style={{position:"absolute",top:6,right:6,background:"rgba(0,0,0,.6)",border:"none",borderRadius:"50%",width:24,height:24,color:"#fff",fontSize:13,cursor:"pointer"}}>✕</button>
                </div>
              ) : (
                <label style={{display:"flex",flexDirection:"column",alignItems:"center",gap:6,border:`1.5px dashed ${dark?"#555":"#F9A8D4"}`,borderRadius:12,padding:"18px",cursor:"pointer",background:dark?"#242424":"#FDF2F8"}}>
                  <span style={{fontSize:26}}>🖼</span>
                  <span style={{fontSize:12,color:"#EC4899",fontFamily:"sans-serif"}}>點擊上傳圖片</span>
                  <span style={{fontSize:11,color:T.textMuted,fontFamily:"sans-serif"}}>JPG / PNG / WEBP</span>
                  <input type="file" accept="image/*" style={{display:"none"}} onChange={e=>{
                    const file=e.target.files?.[0]; if (!file) return;
                    const r=new FileReader();
                    r.onload=ev=>setForm(f=>({...f,image:ev.target.result}));
                    r.readAsDataURL(file); e.target.value="";
                  }}/>
                </label>
              )}
            </div>
            <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:16}}>
              <button onClick={()=>{setShowForm(false);setErrors({});}} style={{background:"none",border:`1px solid ${dark?"#3A3A3A":"#E5E7EB"}`,borderRadius:12,padding:"8px 18px",fontSize:13,cursor:"pointer",color:T.textSub,fontFamily:"sans-serif"}}>取消</button>
              <button onClick={handleAdd} style={{background:"#EC4899",color:"#fff",border:"none",borderRadius:12,padding:"8px 22px",fontSize:13,cursor:"pointer",fontFamily:"sans-serif",fontWeight:600}}>儲存 ✿</button>
            </div>
          </div>
        )}

        {/* Tab bar */}
        <div style={{display:"flex",gap:0,marginTop:20,borderRadius:16,overflowX:"auto",border:`1px solid ${dark?"#2E2E2E":"#F9A8D4"}`,width:"fit-content",maxWidth:"100%"}}>
          {[["all","📚 單字本"],["today","🌱 今日新增"+(todayWords.length>0?` (${todayWords.length})`:"")],["review","🔔 今日複習"+(dueWords.length>0?` (${dueWords.length})`:"")],["grammar","📖 文法"],["quiz","📝 考試"],["write","✍ 手寫"]].map(([key,label])=>(
            <button key={key} onClick={()=>{setTab(key);setReviewIdx(0);setReviewFlip(false);}}
              style={{padding:"8px 14px",fontSize:13,cursor:"pointer",fontFamily:"sans-serif",fontWeight:tab===key?700:400,border:"none",transition:"all .2s",whiteSpace:"nowrap",flexShrink:0,
                background:tab===key?"#EC4899":dark?"#1A1A1A":"#fff",
                color:tab===key?"#fff":dark?"#A0A0A0":"#666E7B"}}>
              {label}
            </button>
          ))}
        </div>

        {/* Review Tab */}
        {tab==="review" && (
          <ReviewPanel
            dueWords={dueWords} reviewIdx={reviewIdx} setReviewIdx={setReviewIdx}
            reviewFlip={reviewFlip} setReviewFlip={setReviewFlip}
            onAnswer={handleReviewAnswer} dark={dark} T={T}
            speak={speak} speakText={speakText} speaking={speaking}
          />
        )}

        {/* Grammar Tab */}
        {tab==="grammar" && (
          <GrammarPanel grammar={grammar} setGrammar={setGrammar} dark={dark} T={T} LC={LC} srsBadge={srsBadge}
            speakText={speakText} onAsk={askGrammar} onChanged={scheduleAutoBackup} showToast={showToast} today={localDate()}
            quizDone={gqDone} onQuizAnswered={handleGQAnswered}/>
        )}

        {/* Handwriting Tab */}
        {tab==="quiz" && (
          <QuizPanel words={words} dark={dark} T={T} speak={speak} speaking={speaking}
            addedDateOf={addedDateOf} today={localDate()} quizLog={quizLog} onFinish={handleQuizFinish}/>
        )}

        {tab==="write" && <HandwritePanel words={words} dark={dark} T={T} speak={speak} speaking={speaking}/>}

        {/* All Words Tab */}
        {(tab==="all"||tab==="today") && (
          <div>
            {/* Today header */}
            {tab==="today" && (
              <div style={{marginTop:18,display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",fontFamily:"sans-serif"}}>
                <span style={{fontSize:14,fontWeight:700,color:dark?"#F9A8D4":"#831843"}}>🌱 今天新增 {todayWords.length} 個單字</span>
                <span style={{fontSize:11,color:T.textSub}}>{todayStr}</span>
                {todayWords.length>0 && (
                  <button onClick={()=>setTab("quiz")}
                    style={{marginLeft:"auto",background:"#EC4899",color:"#fff",border:"none",borderRadius:14,padding:"6px 14px",fontSize:12,cursor:"pointer",fontWeight:600}}>📝 考今天的字</button>
                )}
              </div>
            )}
            {/* Filter */}
            {tab==="all" && <div style={{marginTop:18,display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
              <span style={{fontSize:11,color:T.textSub,fontFamily:"sans-serif"}}>篩選：</span>
              {JLPT_LEVELS.map(lv=>{
                const act=filter===lv;
                const c=lv==="全部"?null:LC[lv];
                return (
                  <button key={lv} onClick={()=>setFilter(lv)} style={{
                    padding:"5px 14px",borderRadius:18,fontSize:12,cursor:"pointer",fontFamily:"sans-serif",
                    fontWeight:act?700:400,transition:"all .15s",
                    background:act?(c?c.bg:dark?"#2E2E2E":"#F9FAFB"):dark?"rgba(255,255,255,.06)":"rgba(255,255,255,.6)",
                    border:act?`1.5px solid ${c?c.border:dark?"#555":"#D1D5DB"}`:`1px solid ${dark?"rgba(255,255,255,.1)":"rgba(0,0,0,.08)"}`,
                    color:act?(c?c.text:dark?"#F5F5F5":"#374151"):dark?"#A0A0A0":"#666E7B",
                  }}>{lv}</button>
                );
              })}
              <span style={{marginLeft:"auto",fontSize:11,color:T.textSub,fontFamily:"sans-serif"}}>{filtered.length} 個單字</span>
              <button onClick={()=>setAskOpen({item:null})}
                style={{background:dark?"#2E2E2E":"#fff",border:"1px solid #F9A8D4",borderRadius:14,padding:"5px 12px",fontSize:12,cursor:"pointer",color:dark?"#F9A8D4":"#9D174D",fontFamily:"sans-serif"}}>💬 問 AI</button>
            </div>}

            {/* Cards */}
            {shown.length===0 ? (
              <div style={{textAlign:"center",padding:"60px 0"}}>
                <div style={{fontSize:36,marginBottom:12}}>✿</div>
                <p style={{color:T.textSub,fontFamily:"sans-serif",fontSize:14}}>{tab==="today" ? "今天還沒有新增單字。傳今天的單字給我，或按「+ 新增」自己加。" : "此等級尚無單字，快去新增吧！"}</p>
              </div>
            ) : (
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(210px,1fr))",gap:16,marginTop:16}}>
                {shown.map(word=>{
                  const c=LC[word.level];
                  const backText=dark?c.border:c.text;
                  const isFlipped=flipped[word.id];
                  const badge=srsBadge(word,dark);
                  const cardH=(word.image||picOf(word))?440:380;
                  return (
                    <div key={word.id} className="fc" onClick={()=>setFlipped(p=>({...p,[word.id]:!p[word.id]}))}
                      style={{position:"relative",height:cardH}}>
                      <div className={`fi${isFlipped?" flipped":""}`} style={{height:cardH}}>

                        {/* FRONT */}
                        <div className="ff" style={{background:dark?"#1A1A1A":"#fff",border:`1px solid ${dark?"#2E2E2E":c.border}`,boxShadow:`0 4px 20px rgba(0,0,0,${dark?.2:.06})`}}>
                          <div style={{height:4,background:`linear-gradient(90deg,${c.dot},${c.border})`}}/>
                          <div style={{padding:"14px 16px",display:"flex",flexDirection:"column",height:"calc(100% - 4px)",boxSizing:"border-box"}}>
                            <div style={{display:"flex",gap:5,marginBottom:10,flexWrap:"wrap"}}>
                              <span style={{background:c.bg,color:c.text,border:`1px solid ${c.border}`,borderRadius:7,padding:"2px 9px",fontSize:10,fontFamily:"sans-serif",fontWeight:700}}>{word.level}</span>
                              <span style={{background:dark?"#2A2A2A":"#F9FAFB",color:dark?"#A0A0A0":"#666E7B",border:`1px solid ${dark?"#3A3A3A":"#E5E7EB"}`,borderRadius:7,padding:"2px 9px",fontSize:10,fontFamily:"sans-serif"}}>{word.pos}</span>
                              <span style={{background:badge.bg,color:badge.color,borderRadius:7,padding:"2px 9px",fontSize:10,fontFamily:"sans-serif",fontWeight:600}}>{badge.label}</span>
                              <button className="db" onClick={e=>{e.stopPropagation();setDelConfirm(word.id);}}
                                style={{marginLeft:"auto",background:"none",border:"none",cursor:"pointer",color:"#FCA5A5",fontSize:13,padding:"0 2px",lineHeight:1}}>✕</button>
                            </div>
                            <div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:10}}>
                              <span lang="ja" style={{fontSize:56,fontWeight:700,color:dark?"#F5F5F5":"#1F2937",lineHeight:1,textAlign:"center"}}>{word.word}</span>
                              <div style={{display:"flex",alignItems:"center",gap:8}}>
                                <PitchReading reading={word.reading} accent={word.accent} color={dark?"#F9A8D4":"#BE185D"} style={{fontSize:17,color:"#EC4899",fontFamily:"sans-serif",letterSpacing:1}}/>
                                <span onClick={e=>{e.stopPropagation();speak(word.word,word.reading,word.id);}}
                                  style={{fontSize:15,cursor:"pointer",display:"inline-block",
                                    animation:speaking===word.id?"pulse .6s ease-in-out infinite alternate":"none",
                                    color:speaking===word.id?c.dot:dark?"#444":"#D1D5DB"}}>🔊</span>
                              </div>
                            </div>
                            <div style={{display:"flex",justifyContent:"space-between",marginTop:8}}>
                              <span style={{fontSize:10,color:T.textMuted,fontFamily:"sans-serif"}}>{addedDateOf(word)?`新增 ${addedDateOf(word)}`:`${word.examples.length} 句例文`}{word.image?" · 🖼":""}</span>
                              <div style={{display:"flex",gap:10}}>
                                <button onClick={e=>{e.stopPropagation();askWord(word);}}
                                  style={{background:"none",border:"none",cursor:"pointer",fontSize:10,color:c.dot,fontFamily:"sans-serif",padding:0}}>
                                  💬 問 AI
                                </button>
                                <button onClick={e=>{e.stopPropagation();setNoteEdit({id:word.id,word:word.word,text:word.note||""});}}
                                  style={{background:"none",border:"none",cursor:"pointer",fontSize:10,color:word.note?c.dot:T.textMuted,fontFamily:"sans-serif",padding:0}}>
                                  📝 {word.note?"注記":"加注記"}
                                </button>
                              </div>
                            </div>
                            {word.note && (
                              <div style={{marginTop:6,fontSize:11,color:dark?"#CCC":"#4B5563",fontFamily:"sans-serif",background:dark?"rgba(255,255,255,.06)":"#F9FAFB",borderRadius:8,padding:"5px 8px",maxHeight:44,overflow:"hidden",whiteSpace:"pre-wrap"}}>{word.note}</div>
                            )}
                          </div>
                        </div>

                        {/* BACK */}
                        <div className="ff fb" style={{background:dark?"#242424":c.bg,border:`1px solid ${dark?"#333":c.border}`,boxShadow:`0 4px 20px rgba(0,0,0,${dark?.2:.06})`}}>
                          <div style={{height:4,background:`linear-gradient(90deg,${c.border},${c.dot})`}}/>
                          <div style={{padding:"12px 14px",display:"flex",flexDirection:"column",height:"calc(100% - 4px)",boxSizing:"border-box"}}>
                            <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",marginBottom:8,flexShrink:0}}>
                              <div style={{display:"flex",alignItems:"baseline",gap:7}}>
                                <span lang="ja" style={{fontSize:17,fontWeight:700,color:backText}}>{word.word}</span>
                                <PitchReading reading={word.reading} accent={word.accent} color={backText} style={{fontSize:12,color:backText,fontFamily:"sans-serif",opacity:.8}}/>
                              </div>
                              <span style={{fontSize:9,color:backText,opacity:.8,background:dark?"rgba(255,255,255,.08)":"rgba(255,255,255,.5)",borderRadius:5,padding:"1px 7px",fontFamily:"sans-serif"}}>例 文</span>
                            </div>
                            {word.meaning && (
                              <div style={{fontSize:13,fontWeight:600,color:dark?"#F5F5F5":"#1F2937",fontFamily:"sans-serif",marginBottom:8,flexShrink:0}}>{word.meaning}</div>
                            )}
                            {word.image && (
                              <div style={{flexShrink:0,marginBottom:7}}>
                                <img src={word.image} alt={word.word} style={{width:"100%",height:120,objectFit:"cover",borderRadius:10,border:`1px solid ${dark?"#333":c.border}`}}/>
                              </div>
                            )}
                            <CardPic word={word} active={!!isFlipped} dark={dark} c={c} onUpdate={patch=>updateWord(word.id,patch)}/>
                            <div className="es" style={{flex:1,overflowY:"auto",display:"flex",flexDirection:"column",gap:6}}>
                              {word.examples.map((ex,i)=>(
                                <div key={i} style={{background:dark?"rgba(255,255,255,.07)":"rgba(255,255,255,.72)",borderRadius:9,padding:"7px 10px",borderLeft:`3px solid ${c.dot}`,flexShrink:0}}>
                                  <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:5}}>
                                    <p lang="ja" style={{fontSize:12,color:dark?"#E5E5E5":"#1F2937",margin:"0 0 2px",lineHeight:1.6,flex:1}}>
                                      <span style={{fontSize:9,color:c.dot,fontWeight:700,marginRight:4,fontFamily:"sans-serif"}}>#{i+1}</span>{ex.ja}
                                    </p>
                                    <button onClick={e=>{e.stopPropagation();speakText(ex.ja);}}
                                      style={{flexShrink:0,background:c.bg,border:`1px solid ${c.border}`,borderRadius:6,padding:"1px 6px",fontSize:11,cursor:"pointer",color:c.text,lineHeight:1.5}}>🔊</button>
                                  </div>
                                  {ex.kana && <p lang="ja" style={{fontSize:10,color:dark?"#A0A0A0":"#666E7B",margin:"0 0 2px",lineHeight:1.5,paddingLeft:14}}>{ex.kana}</p>}
                                  <p style={{fontSize:11,color:dark?"#A0A0A0":"#666E7B",margin:0,lineHeight:1.5,fontFamily:"sans-serif",paddingLeft:14}}>{ex.zh}</p>
                                </div>
                              ))}
                            </div>
                            {word.note && (
                              <div style={{flexShrink:0,marginTop:6,fontSize:11,color:dark?"#DDD":"#374151",fontFamily:"sans-serif",background:dark?"rgba(255,255,255,.07)":"rgba(255,255,255,.72)",borderRadius:9,padding:"6px 9px",whiteSpace:"pre-wrap",maxHeight:60,overflowY:"auto"}}>📝 {word.note}</div>
                            )}
                            <div style={{textAlign:"right",fontSize:9,color:backText,opacity:.8,marginTop:5,flexShrink:0,fontFamily:"sans-serif"}}>{addedDateOf(word)?`新增 ${addedDateOf(word)}　`:""}← 點擊翻回</div>
                          </div>
                        </div>
                      </div>

                      {delConfirm===word.id && (
                        <div onClick={e=>e.stopPropagation()} style={{position:"absolute",inset:0,background:dark?"rgba(15,15,15,.97)":"rgba(255,255,255,.97)",borderRadius:20,border:"1px solid #FCA5A5",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:12,zIndex:5}}>
                          <p style={{fontSize:14,color:"#EF4444",fontFamily:"sans-serif",margin:0}}>確定刪除「{word.word}」？</p>
                          <div style={{display:"flex",gap:8}}>
                            <button onClick={()=>handleDelete(word.id)} style={{background:"#EF4444",color:"#fff",border:"none",borderRadius:10,padding:"8px 18px",fontSize:13,cursor:"pointer",fontFamily:"sans-serif"}}>刪除</button>
                            <button onClick={()=>setDelConfirm(null)} style={{background:"none",border:`1px solid ${dark?"#444":"#E5E7EB"}`,borderRadius:10,padding:"8px 18px",fontSize:13,cursor:"pointer",color:T.textSub,fontFamily:"sans-serif"}}>取消</button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <p style={{textAlign:"center",fontSize:11,color:T.textMuted,fontFamily:"sans-serif",marginTop:40}}>
          ✿ 點擊卡片翻面 · 🔊 朗讀 · 💬 問 AI · 🔔 遺忘曲線複習 · ☁ 備份還原 ✿
        </p>
      </div>
    </div>
  );
}

// ── Handwriting practice ─────────────────────────────────────────
// Shows the reading and meaning; the user writes the kanji with a finger or mouse,
// then checks it against the answer and marks it themselves. No auto grading.
const HAS_KANJI = /[\u4E00-\u9FFF\u3400-\u4DBF々]/;
// Shape score: crop both the drawing and the font-rendered answer to their ink,
// scale them into the same small square, thicken a little, and measure overlap
// both ways (F-score). Only shape is compared; stroke order is not judged.
const SCORE_SIZE = 48, SCORE_FONT = "bold 160px 'Hiragino Sans','Yu Gothic','Noto Sans JP',sans-serif";
function inkMask(src) {
  const w = src.width, h = src.height;
  if (!w || !h) return null;
  const d = src.getContext("2d").getImageData(0,0,w,h).data;
  let x0=w, y0=h, x1=-1, y1=-1;
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) if (d[(y*w+x)*4+3] > 40) {
    if (x<x0) x0=x; if (x>x1) x1=x; if (y<y0) y0=y; if (y>y1) y1=y;
  }
  if (x1 < 0) return null;
  const bw=x1-x0+1, bh=y1-y0+1, side=Math.max(bw,bh), N=SCORE_SIZE;
  const off = document.createElement("canvas"); off.width = off.height = N;
  const c = off.getContext("2d"), k = (N-4)/side, dw = bw*k, dh = bh*k;
  c.drawImage(src, x0, y0, bw, bh, (N-dw)/2, (N-dh)/2, dw, dh);
  const od = c.getImageData(0,0,N,N).data, m = new Uint8Array(N*N);
  for (let i=0; i<N*N; i++) m[i] = od[i*4+3] > 40 ? 1 : 0;
  return m;
}
function dilate(m, r) {
  const N = SCORE_SIZE, out = new Uint8Array(N*N);
  for (let y=0; y<N; y++) for (let x=0; x<N; x++) if (m[y*N+x])
    for (let dy=-r; dy<=r; dy++) for (let dx=-r; dx<=r; dx++) {
      const X=x+dx, Y=y+dy; if (X>=0 && Y>=0 && X<N && Y<N) out[Y*N+X] = 1;
    }
  return out;
}
function glyphCanvas(text) {
  const cv = document.createElement("canvas"), c = cv.getContext("2d");
  c.font = SCORE_FONT;
  cv.width = Math.ceil(c.measureText(text).width) + 40; cv.height = 220;
  c.font = SCORE_FONT; c.fillStyle = "#000"; c.textBaseline = "middle";
  c.fillText(text, 20, 110);
  return cv;
}
function shapeScore(drawCanvas, text) {
  const u = inkMask(drawCanvas); if (!u) return null;
  const g = inkMask(glyphCanvas(text)); if (!g) return null;
  const du = dilate(u, 2), dg = dilate(g, 2);
  let su=0, sg=0, hitU=0, hitG=0;
  for (let i=0; i<u.length; i++) {
    if (u[i]) { su++; if (dg[i]) hitU++; }
    if (g[i]) { sg++; if (du[i]) hitG++; }
  }
  if (!su || !sg) return null;
  const P = hitU/su, R = hitG/sg;
  return P+R ? Math.round(200*P*R/(P+R)) : 0;
}

function shuffled(a) { const b=[...a]; for (let i=b.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [b[i],b[j]]=[b[j],b[i]]; } return b; }

function HandwritePanel({ words, dark, T, speak, speaking }) {
  const [order, setOrder] = useState(()=>shuffled(words.filter(w=>HAS_KANJI.test(w.word)).map(w=>w.id)));
  const [idx, setIdx] = useState(0);
  const [shown, setShown] = useState(false);
  const [trace, setTrace] = useState(false);
  const [score, setScore] = useState({ok:0, ng:0});
  const [points, setPoints] = useState(null);
  const canvasRef = useRef(null), boxRef = useRef(null), drawing = useRef(false), last = useRef(null);
  const ink = dark ? "#F5F5F5" : "#1F2937";

  const byId = Object.fromEntries(words.map(w=>[w.id,w]));
  const list = order.filter(id=>byId[id]);
  const word = list[idx] ? byId[list[idx]] : null;

  // Size the canvas to its box (sharp on retina screens).
  useEffect(() => {
    const cv = canvasRef.current, box = boxRef.current;
    if (!cv || !box) return;
    const fit = () => {
      const w = box.clientWidth, h = 260, r = window.devicePixelRatio || 1;
      cv.width = w*r; cv.height = h*r; cv.style.width = w+"px"; cv.style.height = h+"px";
      const ctx = cv.getContext("2d"); ctx.setTransform(r,0,0,r,0,0);
      ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = 7; ctx.strokeStyle = ink;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [word && word.id, dark]);

  function pos(e) { const r = canvasRef.current.getBoundingClientRect(); return { x:e.clientX-r.left, y:e.clientY-r.top }; }
  function down(e) { e.preventDefault(); canvasRef.current.setPointerCapture?.(e.pointerId); drawing.current = true; last.current = pos(e);
    const ctx = canvasRef.current.getContext("2d"); ctx.beginPath(); ctx.arc(last.current.x,last.current.y,3.5,0,Math.PI*2); ctx.fillStyle=ink; ctx.fill(); }
  function move(e) { if (!drawing.current) return; e.preventDefault(); const p = pos(e); const ctx = canvasRef.current.getContext("2d");
    ctx.beginPath(); ctx.moveTo(last.current.x,last.current.y); ctx.lineTo(p.x,p.y); ctx.stroke(); last.current = p; }
  function up() { drawing.current = false; }
  function clear() { const cv = canvasRef.current; if (cv) cv.getContext("2d").clearRect(0,0,cv.width,cv.height); }

  function check() {
    let p = null;
    try { p = shapeScore(canvasRef.current, word.word); } catch {}
    setPoints(p); setShown(true);
  }
  function next(ok) {
    setScore(s => ok ? {...s, ok:s.ok+1} : {...s, ng:s.ng+1});
    setShown(false); setPoints(null); clear(); setIdx(i=>i+1);
  }
  function restart() { setOrder(shuffled(words.filter(w=>HAS_KANJI.test(w.word)).map(w=>w.id))); setIdx(0); setScore({ok:0,ng:0}); setShown(false); }

  const btn = {border:"none",borderRadius:14,padding:"10px 14px",fontSize:14,cursor:"pointer",fontFamily:"sans-serif",fontWeight:600};

  if (!list.length) return <p style={{textAlign:"center",padding:"60px 0",color:T.textSub,fontFamily:"sans-serif"}}>單字本裡還沒有漢字的單字。</p>;
  if (!word) return (
    <div style={{textAlign:"center",padding:"60px 20px",fontFamily:"sans-serif"}}>
      <div style={{fontSize:48,marginBottom:12}}>✍</div>
      <p style={{color:T.text,fontSize:16,margin:"0 0 6px"}}>這一輪寫完了</p>
      <p style={{color:T.textSub,fontSize:13,margin:"0 0 20px"}}>寫對 {score.ok} 個，寫錯 {score.ng} 個</p>
      <button onClick={restart} style={{...btn,background:"#EC4899",color:"#fff"}}>再練一輪</button>
    </div>
  );

  return (
    <div style={{maxWidth:420,margin:"24px auto 0",fontFamily:"sans-serif"}}>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:12,color:T.textSub,marginBottom:10}}>
        <span>{idx+1} / {list.length}</span><span>✓ {score.ok}　✗ {score.ng}</span>
      </div>
      <div style={{background:T.surface,border:`1px solid ${dark?"#2E2E2E":"#F9A8D4"}`,borderRadius:20,padding:"14px 16px",textAlign:"center",marginBottom:12}}>
        <div style={{display:"flex",justifyContent:"center",alignItems:"center",gap:6}}>
          <PitchReading reading={word.reading} accent={word.accent} color={dark?"#F9A8D4":"#BE185D"} style={{fontSize:22,color:"#EC4899",letterSpacing:1}}/>
          <button aria-label="朗讀" onClick={()=>speak(word.word,word.reading,word.id)} style={{background:"none",border:"none",cursor:"pointer",fontSize:18,color:speaking===word.id?"#EC4899":(dark?"#666":"#9CA3AF")}}>🔊</button>
        </div>
        {word.meaning && <div style={{fontSize:15,fontWeight:600,color:T.text,marginTop:6}}>{word.meaning}</div>}
        <div style={{fontSize:11,color:T.textMuted,marginTop:4}}>用手指（或滑鼠）寫出漢字</div>
      </div>

      <div ref={boxRef} style={{position:"relative",background:dark?"#111":"#fff",border:`1px dashed ${dark?"#444":"#F9A8D4"}`,borderRadius:16,overflow:"hidden"}}>
        {(trace || shown) && (
          <div style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",pointerEvents:"none",
            fontFamily:"'Noto Serif JP','Hiragino Mincho ProN',serif",fontSize:word.word.length>3?64:96,fontWeight:700,
            color: shown ? (dark?"rgba(249,168,212,.55)":"rgba(236,72,153,.35)") : (dark?"rgba(255,255,255,.12)":"rgba(0,0,0,.08)")}}>
            <span lang="ja">{word.word}</span>
          </div>
        )}
        <canvas ref={canvasRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
          style={{display:"block",touchAction:"none",position:"relative"}}/>
      </div>

      <div style={{display:"flex",gap:8,marginTop:10,flexWrap:"wrap"}}>
        <button onClick={clear} style={{...btn,background:dark?"#2E2E2E":"#F3F4F6",color:T.text}}>清除</button>
        <button onClick={()=>setTrace(t=>!t)} style={{...btn,background:trace?"#FDF2F8":(dark?"#2E2E2E":"#F3F4F6"),color:trace?"#BE185D":T.text,border:trace?"1px solid #F9A8D4":"none"}}>描字模式：{trace?"開":"關"}</button>
        {!shown && <button onClick={check} style={{...btn,background:"#EC4899",color:"#fff",marginLeft:"auto"}}>對答案</button>}
      </div>

      {shown && (
        <div style={{marginTop:12}}>
          <div style={{textAlign:"center",marginBottom:6,fontSize:15,fontWeight:700,
            color: points===null ? T.textSub : points>=80 ? "#16A34A" : points>=60 ? "#F59E0B" : "#EF4444"}}>
            {points===null ? "還沒有寫字，沒有分數" : `形狀相似度 ${points} 分　${points>=80?"很像！":points>=60?"差不多，再寫工整一點":"再練練看"}`}
          </div>
          <div style={{textAlign:"center",fontSize:13,color:T.textSub,marginBottom:8}}>
            正確寫法：<span lang="ja" style={{fontFamily:"'Noto Serif JP','Hiragino Mincho ProN',serif",fontSize:30,fontWeight:700,color:T.text,marginLeft:6}}>{word.word}</span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            <button onClick={()=>next(false)} style={{...btn,background:dark?"#2A1A1A":"#FEF2F2",border:"1.5px solid #FCA5A5",color:"#EF4444"}}>✗ 寫錯了</button>
            <button onClick={()=>next(true)} style={{...btn,background:dark?"#1A2A1A":"#F0FDF4",border:"1.5px solid #86EFAC",color:"#16A34A"}}>✓ 寫對了</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Pronunciation check ──────────────────────────────────────────
// Records the user saying the word, runs the browser's own speech recognition
// (ja-JP) when it has one, and compares what it heard with the word and reading.
// Speech recognition cannot judge pitch accent, only which word was heard.
const toHira = (s) => (s||"").replace(/[\u30A1-\u30F6]/g, ch => String.fromCharCode(ch.charCodeAt(0)-0x60));
const normJa = (s) => toHira(s).replace(/[\s、。．.,!！?？「」]/g, "");
function heardMatches(heard, word) {
  const w = normJa(word.word), r = normJa(word.reading);
  return heard.some(h => {
    const n = normJa(h);
    return n===w || n===r || (w.length>=2 && n.includes(w)) || (r.length>=2 && n.includes(r));
  });
}

function PronounceCheck({ word, dark, T }) {
  const [status, setStatus] = useState("idle"); // idle | listening | done | nosr | error
  const [heard, setHeard] = useState([]);
  const [audioUrl, setAudioUrl] = useState(null);
  const recRef = useRef(null), mediaRef = useRef(null), timerRef = useRef(null), heardRef = useRef([]);

  useEffect(() => () => {
    clearTimeout(timerRef.current);
    try { recRef.current && recRef.current.abort(); } catch {}
    try { mediaRef.current && mediaRef.current.state==="recording" && mediaRef.current.stop(); } catch {}
  }, []);
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);

  function finish(final) {
    clearTimeout(timerRef.current);
    try { mediaRef.current && mediaRef.current.state==="recording" && mediaRef.current.stop(); } catch {}
    setHeard(heardRef.current);
    setStatus(final);
  }

  function stop() {
    try { recRef.current ? recRef.current.stop() : finish("nosr"); } catch { finish("done"); }
  }

  async function start() {
    if (status==="listening") { stop(); return; }
    heardRef.current = []; setHeard([]); setAudioUrl(null);
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

    // Recording for playback (optional: some browsers won't share the mic with speech recognition)
    try {
      if (navigator.mediaDevices && window.MediaRecorder) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio:true });
        const mr = new MediaRecorder(stream); const chunks = [];
        mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        mr.onstop = () => {
          stream.getTracks().forEach(t=>t.stop());
          if (chunks.length) setAudioUrl(URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || "audio/mp4" })));
        };
        mr.start(); mediaRef.current = mr;
      }
    } catch { mediaRef.current = null; if (!SR) { setStatus("error"); return; } }

    setStatus("listening");
    if (!SR) { recRef.current = null; timerRef.current = setTimeout(()=>finish("nosr"), 3000); return; }
    try {
      const rec = new SR();
      rec.lang = "ja-JP"; rec.interimResults = false; rec.maxAlternatives = 5; rec.continuous = false;
      rec.onresult = e => { heardRef.current = Array.from(e.results[0] || []).map(a=>a.transcript); };
      rec.onerror = () => {};
      rec.onend = () => finish("done");
      recRef.current = rec; rec.start();
      timerRef.current = setTimeout(()=>{ try { rec.stop(); } catch { finish("done"); } }, 6000);
    } catch { recRef.current = null; timerRef.current = setTimeout(()=>finish("nosr"), 3000); }
  }

  const ok = status==="done" && heard.length>0 && heardMatches(heard, word);
  const btn = {border:"none",borderRadius:14,padding:"8px 14px",fontSize:13,cursor:"pointer",fontFamily:"sans-serif"};
  return (
    <div style={{marginTop:12,background:T.surface,border:`1px solid ${dark?"#2E2E2E":"#F3F4F6"}`,borderRadius:16,padding:"10px 12px",fontFamily:"sans-serif"}}>
      <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
        <button onClick={start} style={{...btn,background:status==="listening"?"#EF4444":"#EC4899",color:"#fff",fontWeight:600}}>
          {status==="listening" ? "● 錄音中…再按一下停止" : "🎤 唸唸看"}
        </button>
        {audioUrl && status!=="listening" && (
          <button onClick={()=>new Audio(audioUrl).play().catch(()=>{})} style={{...btn,background:dark?"#2E2E2E":"#F3F4F6",color:T.text}}>▶ 我的錄音</button>
        )}
      </div>
      {status==="done" && (
        <p style={{margin:"8px 0 0",fontSize:13,color: heard.length===0 ? T.textSub : ok ? "#16A34A" : "#EF4444"}}>
          {heard.length===0 ? "沒有聽清楚，再唸一次看看" :
            ok ? `✓ 讀音正確（聽到「${heard[0]}」）` : `✗ 聽到「${heard[0]}」，再對照 🔊 唸一次`}
        </p>
      )}
      {status==="nosr" && <p style={{margin:"8px 0 0",fontSize:12,color:T.textSub}}>這個瀏覽器不支援語音辨識，只能錄音後自己跟 🔊 比對。</p>}
      {status==="error" && <p style={{margin:"8px 0 0",fontSize:12,color:"#EF4444"}}>沒有麥克風權限，請在設定裡允許這個網站使用麥克風。</p>}
      <p style={{margin:"6px 0 0",fontSize:10,color:T.textMuted}}>只判斷念的是不是這個字，聽不出重音高低。</p>
    </div>
  );
}

// ── ReviewPanel ──────────────────────────────────────────────────
function ReviewPanel({ dueWords, reviewIdx, setReviewIdx, reviewFlip, setReviewFlip, onAnswer, dark, T, speak, speakText, speaking }) {
  const done = dueWords.length===0 || reviewIdx>=dueWords.length;

  if (done) return (
    <div style={{textAlign:"center",padding:"60px 20px"}}>
      <div style={{fontSize:52,marginBottom:16}}>🎉</div>
      <h3 style={{color:dark?"#F5F5F5":"#1F2937",fontFamily:"sans-serif",fontSize:18,margin:"0 0 8px"}}>今日複習完成！</h3>
      <p style={{color:T.textSub,fontFamily:"sans-serif",fontSize:14,margin:"0 0 24px"}}>
        {dueWords.length===0?"目前沒有需要複習的單字 ✿":`完成了 ${reviewIdx} 張卡片的複習`}
      </p>
      <button onClick={()=>{setReviewIdx(0);setReviewFlip(false);}}
        style={{background:"#EC4899",color:"#fff",border:"none",borderRadius:16,padding:"10px 28px",fontSize:14,cursor:"pointer",fontFamily:"sans-serif",fontWeight:600}}>
        再複習一次
      </button>
    </div>
  );

  const word = dueWords[reviewIdx];
  const c = LC[word.level];
  const badge = srsBadge(word, dark);
  const stage = word.srs?.stage ?? 0;
  const Speaker = ({onPress, active, size=18}) => (
    <button aria-label="朗讀" onClick={e=>{e.stopPropagation();onPress();}}
      style={{background:"none",border:"none",cursor:"pointer",fontSize:size,lineHeight:1,padding:"2px 4px",
        color:active?c.dot:(dark?"#666":"#9CA3AF"),
        animation:active?"pulse .6s ease-in-out infinite alternate":"none"}}>🔊</button>
  );

  return (
    <div style={{maxWidth:400,margin:"24px auto 0"}}>
      <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:16,fontFamily:"sans-serif"}}>
        <span style={{fontSize:12,color:T.textSub}}>{reviewIdx+1} / {dueWords.length}</span>
        <div style={{flex:1,height:6,background:dark?"#2E2E2E":"#F3F4F6",borderRadius:3,overflow:"hidden"}}>
          <div style={{width:`${(reviewIdx/dueWords.length)*100}%`,height:"100%",background:"#EC4899",borderRadius:3,transition:"width .4s"}}/>
        </div>
        <span style={{fontSize:11,color:T.textMuted}}>Lv.{stage+1}/{SRS_INTERVALS.length}</span>
      </div>

      <div onClick={()=>setReviewFlip(f=>!f)}
        style={{background:dark?"#1A1A1A":"#fff",border:`1px solid ${dark?"#2E2E2E":c.border}`,borderRadius:24,overflow:"hidden",cursor:"pointer",boxShadow:`0 8px 32px rgba(0,0,0,${dark?.25:.1})`,minHeight:300,display:"flex",flexDirection:"column"}}>
        <div style={{height:4,background:`linear-gradient(90deg,${c.dot},${c.border})`}}/>
        <div style={{flex:1,padding:"24px",display:"flex",flexDirection:"column"}}>
          {!reviewFlip ? (
            <div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:16}}>
              <span style={{background:badge.bg,color:badge.color,borderRadius:10,padding:"3px 12px",fontSize:11,fontFamily:"sans-serif",fontWeight:600}}>{badge.label}</span>
              <div style={{display:"flex",alignItems:"center",gap:6}}>
                <span lang="ja" style={{fontSize:68,fontWeight:700,color:dark?"#F5F5F5":"#1F2937",lineHeight:1}}>{word.word}</span>
                <Speaker size={22} active={speaking===word.id} onPress={()=>speak(word.word,word.reading,word.id)}/>
              </div>
              <div style={{color:T.textMuted,fontSize:12,fontFamily:"sans-serif"}}>點擊翻面查看讀音與例句</div>
            </div>
          ) : (
            <div style={{flex:1,display:"flex",flexDirection:"column",gap:12}}>
              <div style={{textAlign:"center"}}>
                <div lang="ja" style={{fontSize:44,fontWeight:700,color:dark?"#F5F5F5":"#1F2937",lineHeight:1,marginBottom:6}}>{word.word}</div>
                <div style={{display:"flex",justifyContent:"center",alignItems:"center",gap:4}}><PitchReading reading={word.reading} accent={word.accent} color={dark?"#F9A8D4":"#BE185D"} style={{fontSize:19,color:"#EC4899",fontFamily:"sans-serif",letterSpacing:1}}/><Speaker active={speaking===word.id} onPress={()=>speak(word.word,word.reading,word.id)}/></div>
                {word.meaning && <div style={{fontSize:16,fontWeight:600,color:dark?"#F5F5F5":"#1F2937",fontFamily:"sans-serif",marginTop:8}}>{word.meaning}</div>}
                <div style={{fontSize:12,color:T.textSub,fontFamily:"sans-serif",marginTop:4}}>{word.posDetail||word.pos} · {word.level}</div>
              </div>
              {word.image && <img src={word.image} alt="" style={{width:"100%",height:90,objectFit:"cover",borderRadius:10}}/>}
              {!word.image && picOf(word) && <img src={picOf(word).src} alt="" style={{width:"100%",height:90,objectFit:"cover",borderRadius:10}}/>}
              <div style={{display:"flex",flexDirection:"column",gap:7}}>
                {word.examples.slice(0,2).map((ex,i)=>(
                  <div key={i} style={{background:dark?"rgba(255,255,255,.06)":c.bg,borderRadius:9,padding:"8px 11px",borderLeft:`3px solid ${c.dot}`}}>
                    <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:6}}>
                      <p lang="ja" style={{fontSize:13,color:dark?"#E5E5E5":"#1F2937",margin:"0 0 2px",lineHeight:1.6,flex:1}}>{ex.ja}</p>
                      <Speaker size={15} onPress={()=>speakText(ex.ja)}/>
                    </div>
                    {ex.kana && <p lang="ja" style={{fontSize:11,color:T.textSub,margin:"0 0 2px",lineHeight:1.5}}>{ex.kana}</p>}
                    <p style={{fontSize:11,color:T.textSub,margin:0,fontFamily:"sans-serif"}}>{ex.zh}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {!word.isGrammar && <PronounceCheck key={word.id} word={word} dark={dark} T={T}/>}

      {reviewFlip ? (
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,marginTop:14}}>
          <button onClick={()=>onAnswer(word.id,"forgot")}
            style={{background:dark?"#2A1A1A":"#FEF2F2",border:"1.5px solid #FCA5A5",borderRadius:16,padding:"14px 6px",fontSize:15,cursor:"pointer",color:"#EF4444",fontFamily:"sans-serif",fontWeight:700}}>
            ✗ 忘了
          </button>
          <button onClick={()=>onAnswer(word.id,"fuzzy")}
            style={{background:dark?"#2A2410":"#FFFBEB",border:"1.5px solid #FCD34D",borderRadius:16,padding:"14px 6px",fontSize:15,cursor:"pointer",color:dark?"#FCD34D":"#B45309",fontFamily:"sans-serif",fontWeight:700}}>
            〜 模糊
          </button>
          <button onClick={()=>onAnswer(word.id,"remembered")}
            style={{background:dark?"#1A2A1A":"#F0FDF4",border:"1.5px solid #86EFAC",borderRadius:16,padding:"14px 6px",fontSize:15,cursor:"pointer",color:"#16A34A",fontFamily:"sans-serif",fontWeight:700}}>
            ✓ 記得
          </button>
        </div>
      ) : (
        <button onClick={()=>setReviewFlip(true)}
          style={{width:"100%",marginTop:14,background:"#EC4899",color:"#fff",border:"none",borderRadius:16,padding:"14px",fontSize:14,cursor:"pointer",fontFamily:"sans-serif",fontWeight:600}}>
          翻面看答案
        </button>
      )}
    </div>
  );
}

// ── QAItem ───────────────────────────────────────────────────────
function QAItem({ q, a, color, bg, border, dark }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{border:`1px solid ${border}`,borderRadius:11,overflow:"hidden"}}>
      <button onClick={()=>setOpen(o=>!o)}
        style={{width:"100%",background:open?bg:dark?"#1E1E1E":"#FAFAFA",border:"none",padding:"10px 13px",display:"flex",alignItems:"center",justifyContent:"space-between",cursor:"pointer",textAlign:"left",gap:8}}>
        <span style={{fontSize:13,fontWeight:600,color:open?color:dark?"#D1D5DB":"#374151",lineHeight:1.4,fontFamily:"sans-serif",flex:1}}>Q. {q}</span>
        <span style={{fontSize:11,color:open?color:dark?"#A0A0A0":"#666E7B",flexShrink:0,transition:"transform .2s",display:"inline-block",transform:open?"rotate(180deg)":"rotate(0)"}}>▼</span>
      </button>
      {open && (
        <div style={{background:bg,padding:"9px 13px 11px",borderTop:`1px solid ${border}`}}>
          <p style={{fontSize:13,color:dark?"#E5E5E5":"#374151",margin:0,lineHeight:1.75,fontFamily:"sans-serif"}}>
            <span style={{fontWeight:700,color,marginRight:5}}>A.</span>{a}
          </p>
        </div>
      )}
    </div>
  );
}

// ── Field & inputStyle ───────────────────────────────────────────
function Field({ label, error, children, style, dark }) {
  return (
    <div style={style}>
      <label style={{display:"block",fontSize:11,color:error?"#EF4444":dark?"#A0A0A0":"#666E7B",marginBottom:5,fontFamily:"sans-serif"}}>{label}</label>
      {children}
      {error && <p style={{fontSize:11,color:"#EF4444",margin:"3px 0 0",fontFamily:"sans-serif"}}>{error}</p>}
    </div>
  );
}

function IS(error, dark) {
  return {
    width:"100%",boxSizing:"border-box",padding:"8px 11px",borderRadius:9,
    border:`1px solid ${error?"#FCA5A5":dark?"#3A3A3A":"#E5E7EB"}`,fontSize:14,
    fontFamily:"'Noto Serif JP',serif",outline:"none",
    background:dark?"#2A2A2A":"#FAFAFA",
    color:dark?"#F5F5F5":"#1F2937",transition:"border .15s",
  };
}
