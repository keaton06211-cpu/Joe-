import { useState } from "react";

// 文法 AI 出題：從自己的文法卡出 JLPT 風格的排序題和選擇題。
// 題目由 /api/grammar-quiz（Vercel 伺服器端呼叫 Gemini）產生；做過的題目會記下來，之後不再出現。
export const GQ_DONE_KEY = "joe-tangocho-grammar-quiz-done-v1";
export const qKey = (s) => String(s || "").replace(/[\s、。，．,.!?！？「」『』（）()・…]/g, "");

export function loadGQDone() {
  try { const v = JSON.parse(localStorage.getItem(GQ_DONE_KEY)); return Array.isArray(v) ? v : []; } catch { return []; }
}
// Union of two done lists (by sentence), oldest first, at most 1000.
export function mergeGQDone(a, b) {
  const seen = new Set(), out = [];
  for (const d of [...(a || []), ...(b || [])].sort((x, y) => String(x.at || "").localeCompare(String(y.at || "")))) {
    if (!d || !d.k || seen.has(d.k)) continue;
    seen.add(d.k); out.push(d);
  }
  return out.slice(-1000);
}

const SCOPES = ["全部", "N1", "N2", "N3"];
const WHENS  = [["all", "不限"], ["today", "今天新增"], ["week", "最近 7 天"]];
const TYPES  = [["mix", "混合"], ["order", "排序題"], ["choice", "選擇題"]];
const COUNTS = [5, 10];

function daysAgo(today, n) {
  const d = new Date(today + "T00:00:00"); d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function shuffle(a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
// For a retry, mix the options again and keep the answer.
function reshuffle(q) {
  const options = shuffle(q.options.map((_, i) => i)).map(i => q.options[i]);
  if (q.type !== "order") return { ...q, options };
  const pieces = q.order.map(i => q.options[i]);
  return { ...q, options, order: pieces.map(p => options.indexOf(p)) };
}

export default function GrammarQuiz({ grammar, dark, T, LC, today, addedOf, done, onAnswered, onWrong, onClose }) {
  const [scope, setScope] = useState("全部");
  const [when,  setWhen]  = useState("all");
  const [type,  setType]  = useState("mix");
  const [count, setCount] = useState(5);
  const [stage, setStage] = useState("setup");  // setup | loading | quiz | result
  const [err,   setErr]   = useState("");
  const [qs,    setQs]    = useState([]);
  const [idx,   setIdx]   = useState(0);
  const [pick,  setPick]  = useState(null);
  const [wrong, setWrong] = useState([]);
  const [retry, setRetry] = useState(false);

  const pool = grammar.filter(g => {
    if (scope !== "全部" && g.level !== scope) return false;
    const d = addedOf(g);
    if (when === "today") return d === today;
    if (when === "week") return d && d >= daysAgo(today, 6);
    return true;
  });

  async function start() {
    if (!pool.length) return;
    setErr(""); setStage("loading");
    const items = shuffle(pool).slice(0, Math.min(12, Math.max(count, 3)));
    const names = new Set(items.map(g => g.pattern));
    const doneKeys = new Set(done.map(d => d.k));
    const avoid = done.filter(d => names.has(d.p)).slice(-120).map(d => d.s || "");
    try {
      const r = await fetch("/api/grammar-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count, type, avoid,
          items: items.map(g => ({ pattern: g.pattern, connect: g.connect, meaning: g.meaning, level: g.level, example: g.examples?.[0]?.ja || "" })) }),
      });
      let data = {};
      try { data = await r.json(); } catch {}
      if (!r.ok || !Array.isArray(data.questions)) throw new Error(data.message || (r.status === 404 ? "這個版本還沒有出題的伺服器功能。" : "AI 沒有出題，請再試一次。"));
      const fresh = data.questions.filter(q => !doneKeys.has(qKey(q.full)));
      if (!fresh.length) throw new Error("AI 出的都是做過的題目，請再按一次「出題」。");
      setQs(fresh); setIdx(0); setPick(null); setWrong([]); setRetry(false); setStage("quiz");
    } catch (e) {
      setErr(navigator.onLine === false ? "沒有網路，連上後再試。" : (e.message || "AI 沒有出題，請再試一次。"));
      setStage("setup");
    }
  }

  function answer(i) {
    if (pick !== null) return;
    const q = qs[idx];
    setPick(i);
    const ok = q.options[i] === q.answerText;
    if (!ok) setWrong(w => [...w, q]);
    if (!retry) onAnswered(q);
    if (!ok) onWrong(q.pattern);
  }
  function next() {
    if (idx + 1 < qs.length) { setIdx(idx + 1); setPick(null); }
    else setStage("result");
  }
  function redoWrong() {
    setQs(shuffle(wrong).map(reshuffle)); setIdx(0); setPick(null); setWrong([]); setRetry(true); setStage("quiz");
  }

  const pink = dark ? "#F9A8D4" : "#831843";
  const chip = (act, c) => ({
    padding:"5px 12px",borderRadius:18,fontSize:12,cursor:"pointer",fontFamily:"sans-serif",fontWeight:act?700:400,
    background:act?(c?c.bg:dark?"#2E2E2E":"#F9FAFB"):dark?"rgba(255,255,255,.06)":"rgba(255,255,255,.6)",
    border:act?`1.5px solid ${c?c.border:dark?"#555":"#D1D5DB"}`:`1px solid ${dark?"rgba(255,255,255,.1)":"rgba(0,0,0,.08)"}`,
    color:act?(c?c.text:dark?"#F5F5F5":"#374151"):dark?"#A0A0A0":"#666E7B",
  });
  const row = {display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"};
  const lbl = {fontSize:12,color:T.textSub,width:40,flexShrink:0};
  const mainBtn = {background:"#EC4899",color:"#fff",border:"none",borderRadius:14,padding:"10px 20px",fontSize:14,cursor:"pointer",fontWeight:700};
  const subBtn = {background:dark?"#2E2E2E":"#fff",border:"1px solid #F9A8D4",borderRadius:14,padding:"9px 16px",fontSize:13,cursor:"pointer",color:dark?"#F9A8D4":"#9D174D",fontWeight:600};
  const q = qs[idx];

  return (
    <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.4)",zIndex:996,display:"flex",alignItems:"flex-end",justifyContent:"center",padding:"16px 12px"}}>
      <div onClick={e=>e.stopPropagation()} style={{background:T.modalBg,borderRadius:20,width:"100%",maxWidth:520,maxHeight:"88vh",display:"flex",flexDirection:"column",boxShadow:"0 8px 32px rgba(0,0,0,.25)",fontFamily:"sans-serif",overflow:"hidden"}}>
        <div style={{padding:"14px 16px 10px",borderBottom:`1px solid ${dark?"#333":"#FCE7F3"}`,display:"flex",alignItems:"center",gap:8}}>
          <div style={{flex:1,fontSize:15,fontWeight:700,color:pink}}>🎯 AI 出題{stage==="quiz" ? `　${idx+1} / ${qs.length}${retry?"（重做錯的）":""}` : ""}</div>
          <button onClick={onClose} aria-label="關閉" style={{background:"none",border:"none",fontSize:20,cursor:"pointer",color:T.textSub}}>✕</button>
        </div>

        <div style={{flex:1,overflowY:"auto",padding:"14px 16px",display:"flex",flexDirection:"column",gap:12}}>
          {(stage==="setup" || stage==="loading") && (<>
            <div style={row}><span style={lbl}>等級</span>{SCOPES.map(s=>(
              <button key={s} onClick={()=>setScope(s)} style={chip(scope===s, s==="全部"?null:LC[s])}>{s}</button>))}</div>
            <div style={row}><span style={lbl}>範圍</span>{WHENS.map(([k,l])=>(
              <button key={k} onClick={()=>setWhen(k)} style={chip(when===k)}>{l}</button>))}</div>
            <div style={row}><span style={lbl}>題型</span>{TYPES.map(([k,l])=>(
              <button key={k} onClick={()=>setType(k)} style={chip(type===k)}>{l}</button>))}</div>
            <div style={row}><span style={lbl}>題數</span>{COUNTS.map(n=>(
              <button key={n} onClick={()=>setCount(n)} style={chip(count===n)}>{n} 題</button>))}</div>
            <div style={{fontSize:12,color:T.textSub,lineHeight:1.7}}>
              {pool.length ? `會從這 ${pool.length} 個文法出題。做過的題目不會再出現。` : "這個範圍裡還沒有文法，換個等級或範圍試試。"}
            </div>
            {err && <div style={{fontSize:12,color:"#EF4444",background:dark?"#2A1A1A":"#FEF2F2",borderRadius:10,padding:"8px 10px"}}>{err}</div>}
            <button onClick={start} disabled={!pool.length || stage==="loading"} style={{...mainBtn,opacity:!pool.length||stage==="loading"?.5:1}}>
              {stage==="loading" ? "AI 出題中…" : "出題 ✿"}
            </button>
          </>)}

          {stage==="quiz" && q && (<>
            <div style={{display:"flex",gap:6,alignItems:"center"}}>
              {q.level && LC[q.level] && <span style={{background:LC[q.level].bg,color:LC[q.level].text,border:`1px solid ${LC[q.level].border}`,borderRadius:7,padding:"2px 8px",fontSize:10,fontWeight:700}}>{q.level}</span>}
              <span style={{fontSize:12,color:T.textSub}}>{q.type==="order" ? "排序題：選出放在 ★ 的選項" : "選擇題：選出最適合填入空格的選項"}</span>
            </div>
            <div lang="ja" style={{fontSize:18,lineHeight:1.9,color:T.text,fontFamily:"'Noto Serif JP','Hiragino Mincho ProN',serif",background:dark?"rgba(255,255,255,.06)":"#F9FAFB",borderRadius:12,padding:"12px 14px"}}>
              {q.type==="order" ? (<>
                {q.before}
                {[1,2,3,4].map(n=>(
                  <span key={n} style={{display:"inline-block",minWidth:44,margin:"0 3px",borderBottom:`2px solid ${dark?"#888":"#9CA3AF"}`,textAlign:"center",color:"#EC4899",fontFamily:"sans-serif",fontSize:14}}>{n===q.starPos?"★":"\u00A0"}</span>
                ))}
                {q.after}
              </>) : q.stem}
            </div>
            <div style={{display:"grid",gap:8}}>
              {q.options.map((o,i)=>{
                const isAns = o===q.answerText, chosen = pick===i, shown = pick!==null;
                const bc = shown && isAns ? "#86EFAC" : shown && chosen ? "#FCA5A5" : dark?"#444":"#E5E7EB";
                const bg = shown && isAns ? (dark?"#12301E":"#F0FDF4") : shown && chosen ? (dark?"#2A1A1A":"#FEF2F2") : dark?"#1A1A1A":"#fff";
                return (
                  <button key={i} onClick={()=>answer(i)} disabled={shown}
                    style={{display:"flex",gap:10,alignItems:"center",textAlign:"left",background:bg,border:`1.5px solid ${bc}`,borderRadius:12,padding:"10px 12px",cursor:shown?"default":"pointer",color:T.text}}>
                    <span style={{fontSize:13,fontWeight:700,color:T.textSub,width:16}}>{i+1}</span>
                    <span lang="ja" style={{flex:1,fontSize:15,fontFamily:"'Noto Serif JP','Hiragino Mincho ProN',serif"}}>{o}</span>
                    {shown && isAns && <span style={{fontSize:13,color:"#16A34A",fontWeight:700}}>✓</span>}
                    {shown && chosen && !isAns && <span style={{fontSize:13,color:"#EF4444",fontWeight:700}}>✗</span>}
                  </button>
                );
              })}
            </div>
            {pick!==null && (
              <div style={{display:"flex",flexDirection:"column",gap:6,borderRadius:12,padding:"10px 12px",background:dark?"rgba(255,255,255,.06)":"#FFF7ED"}}>
                <div style={{fontSize:14,fontWeight:700,color:q.options[pick]===q.answerText?"#16A34A":"#EF4444"}}>
                  {q.options[pick]===q.answerText ? "✓ 答對了！" : `✗ 答錯了，答案是 ${q.options.indexOf(q.answerText)+1}`}
                </div>
                {q.type==="order" && <div style={{fontSize:12,color:T.textSub}}>正確順序：{q.order.map(i=>i+1).join(" → ")}</div>}
                <div lang="ja" style={{fontSize:14,color:T.text,fontFamily:"'Noto Serif JP','Hiragino Mincho ProN',serif",lineHeight:1.6}}>{q.full}</div>
                {q.kana && <div lang="ja" style={{fontSize:12,color:T.textSub,lineHeight:1.5}}>{q.kana}</div>}
                {q.zh && <div style={{fontSize:12,color:T.textSub}}>{q.zh}</div>}
                <div style={{fontSize:13,color:T.text,lineHeight:1.6}}><b>{q.pattern}</b>　{q.explain}</div>
              </div>
            )}
            {pick!==null && <button onClick={next} style={mainBtn}>{idx+1<qs.length ? "下一題 →" : "看結果"}</button>}
          </>)}

          {stage==="result" && (<>
            <div style={{textAlign:"center",padding:"6px 0"}}>
              <div style={{fontSize:13,color:T.textSub}}>{retry ? "重做錯的" : "這一組"}答對</div>
              <div style={{fontSize:34,fontWeight:700,color:pink}}>{qs.length-wrong.length} / {qs.length}</div>
            </div>
            {wrong.length>0 ? (<>
              <div style={{fontSize:12,color:T.textSub}}>答錯的題目（相關文法已排進「🔔 今日複習」）：</div>
              {wrong.map((w,i)=>(
                <div key={i} style={{fontSize:13,borderLeft:"3px solid #FCA5A5",padding:"4px 10px",color:T.text}}>
                  <b>{w.pattern}</b><div lang="ja" style={{fontFamily:"'Noto Serif JP','Hiragino Mincho ProN',serif",marginTop:2}}>{w.full}</div>
                </div>
              ))}
              <button onClick={redoWrong} style={mainBtn}>重做錯的（{wrong.length} 題）</button>
              <button onClick={()=>{setStage("setup");setErr("");}} style={subBtn}>再出一組新題目</button>
            </>) : (<>
              <div style={{textAlign:"center",fontSize:14,color:T.text}}>✿ 全對，太厲害了！</div>
              <button onClick={()=>{setStage("setup");setErr("");}} style={mainBtn}>再出一組新題目</button>
            </>)}
          </>)}
        </div>
      </div>
    </div>
  );
}
