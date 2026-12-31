import { useState } from "react";
import GrammarQuiz from "./GrammarQuiz";

// 文法分頁：每張文法卡有句型、接續方式、中文意思、例句和注記。
// 到期的文法會和單字一起出現在「今日複習」。
export const GRAMMAR_KEY          = "joe-tangocho-grammar-v1";
export const GRAMMAR_IMPORTED_KEY = "joe-tangocho-grammar-imported-v1";
export const GRAMMAR_URL          = "/daily-grammar.json";

export function loadGrammar() {
  try { const v = JSON.parse(localStorage.getItem(GRAMMAR_KEY)); return Array.isArray(v) ? fixGrammarIds(v) : []; } catch { return []; }
}
// Two daily batches on the same date used to give cards the same id. Give later copies their own id
// (notes and review data stay on the card).
export function fixGrammarIds(list) {
  const used = new Set();
  return list.map(g => {
    if (!g || !used.has(g.id)) { if (g) used.add(g.id); return g; }
    let id = `g${g.addedDate || ""}-${gKey(g)}`, n = 2;
    while (used.has(id)) id = `g${g.addedDate || ""}-${gKey(g)}-${n++}`;
    used.add(id);
    return { ...g, id };
  });
}
export function loadGrammarImported() {
  try { return new Set(JSON.parse(localStorage.getItem(GRAMMAR_IMPORTED_KEY)) || []); } catch { return new Set(); }
}
export const gKey = (g) => (g.pattern || "").replace(/\s/g, "");
// The day a grammar point was added (taught), shown on its card.
export const gAddedDate = (g) => g.addedDate || g.createdAt || "";

// Turns daily-grammar.json into new grammar cards, skipping ones already there or imported once.
export function dailyToGrammar(data, existing, imported, today) {
  const have = new Set(existing.map(gKey));
  const fresh = [], seen = [], dates = {};
  for (const b of (data && Array.isArray(data.batches) ? data.batches : [])) {
    if (!b || !b.date || b.date > today || !Array.isArray(b.items)) continue;
    for (const it of b.items) {
      if (!it || !it.pattern) continue;
      const key = gKey(it);
      seen.push(key);
      if (it.addedDate) dates[key] = it.addedDate;
      if (imported.has(key) || have.has(key)) continue;
      have.add(key);
      fresh.push({
        id:`g${b.date}-${key}`, kind:"grammar",
        pattern:it.pattern, connect:it.connect||"", meaning:it.meaning||"", level:it.level||b.level||"N2",
        examples:it.example ? [{ja:it.example, zh:it.exampleMeaning||"", ...(it.exampleReading ? {kana:it.exampleReading} : {})}] : [],
        source:b.source||"", addedDate:it.addedDate||b.date, createdAt:today,
      });
    }
  }
  return { fresh, seen, dates };
}

// Shape a grammar card like a word card so 今日複習 can show it.
export function grammarAsReviewCard(g) {
  return { ...g, isGrammar:true, word:g.pattern, reading:"", accent:[], pos:"文法", createdAt:gAddedDate(g),
    posDetail: g.connect ? `文法 · 接續：${g.connect}` : "文法", examples:g.examples||[] };
}

const EMPTY = { pattern:"", connect:"", meaning:"", level:"N2", ja:"", zh:"" };
const LEVEL_ORDER = ["N1","N2","N3","N4","N5"];
// Sort by JLPT level (N1 first, no level last), then newest added first.
export function sortGrammar(list) {
  const rank = (g) => { const i = LEVEL_ORDER.indexOf(g.level); return i < 0 ? 99 : i; };
  return [...list].sort((a,b) => rank(a)-rank(b) || gAddedDate(b).localeCompare(gAddedDate(a)));
}

export default function GrammarPanel({ grammar, setGrammar, dark, T, LC, srsBadge, speakText, onAsk, onChanged, showToast, today, quizDone, onQuizAnswered }) {
  const [open,   setOpen]   = useState({});
  const [adding, setAdding] = useState(false);
  const [form,   setForm]   = useState(EMPTY);
  const [noteId, setNoteId] = useState(null);
  const [noteTx, setNoteTx] = useState("");
  const [delId,  setDelId]  = useState(null);
  const [lv,     setLv]     = useState("全部");
  const [quiz,   setQuiz]   = useState(false);

  // A grammar point answered wrong in AI 出題 goes back into 今日複習.
  function quizWrong(pattern) {
    setGrammar(p => p.map(g => g.pattern===pattern ? {...g, srs:{stage:0, nextReview:Date.now(), lastReview:g.srs?.lastReview || null}} : g));
    onChanged();
  }

  // 全部 / N1 / N2 / N3 always; N4 and N5 only when there is grammar at that level.
  const levels = ["全部", ...LEVEL_ORDER.filter(l => ["N1","N2","N3"].includes(l) || grammar.some(g=>g.level===l))];
  const countOf = (l) => l==="全部" ? grammar.length : grammar.filter(g=>g.level===l).length;
  const shown = sortGrammar(lv==="全部" ? grammar : grammar.filter(g=>g.level===lv));

  function add() {
    if (!form.pattern.trim() || !form.meaning.trim()) { showToast("請填句型和意思"); return; }
    const g = { id:`g${Date.now()}`, kind:"grammar", pattern:form.pattern.trim(), connect:form.connect.trim(),
      meaning:form.meaning.trim(), level:form.level,
      examples: form.ja.trim() ? [{ja:form.ja.trim(), zh:form.zh.trim()}] : [], createdAt:today };
    setGrammar(p => [g, ...p]);
    setForm(EMPTY); setAdding(false); showToast("✿ 文法新增成功！"); onChanged();
  }
  function saveNote(id) {
    const text = noteTx.trim();
    setGrammar(p => p.map(g => g.id===id ? {...g, note:text} : g));
    setNoteId(null); showToast(text ? "📝 注記已儲存" : "已清除注記"); onChanged();
  }
  function del(id) {
    setGrammar(p => p.filter(g => g.id!==id));
    setDelId(null); showToast("已刪除文法"); onChanged();
  }

  const input = {width:"100%",boxSizing:"border-box",borderRadius:10,border:`1px solid ${dark?"#444":"#F9A8D4"}`,padding:"8px 10px",fontSize:14,background:dark?"#111":"#fff",color:T.text,fontFamily:"sans-serif"};
  const lbl = {fontSize:11,color:T.textSub,margin:"0 0 4px"};

  return (
    <div style={{marginTop:18,fontFamily:"sans-serif"}}>
      {quiz && <GrammarQuiz grammar={grammar} dark={dark} T={T} LC={LC} today={today} addedOf={gAddedDate}
        done={quizDone||[]} onAnswered={onQuizAnswered||(()=>{})} onWrong={quizWrong} onClose={()=>setQuiz(false)}/>}
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
        <span style={{fontSize:12,color:T.textSub}}>{shown.length} 個文法 · 到期的會出現在「🔔 今日複習」</span>
        {grammar.length>0 && (
          <button onClick={()=>setQuiz(true)}
            style={{marginLeft:"auto",background:dark?"#2E2E2E":"#fff",border:"1px solid #F9A8D4",borderRadius:14,padding:"6px 12px",fontSize:12,cursor:"pointer",color:dark?"#F9A8D4":"#9D174D",fontWeight:600}}>🎯 AI 出題</button>
        )}
        <button onClick={()=>{setAdding(a=>!a);setForm(EMPTY);}}
          style={{marginLeft:grammar.length>0?0:"auto",background:adding?"none":"#EC4899",color:adding?T.textSub:"#fff",border:adding?`1px solid ${dark?"#444":"#E5E7EB"}`:"none",borderRadius:14,padding:"6px 14px",fontSize:12,cursor:"pointer",fontWeight:600}}>
          {adding?"✕ 取消":"+ 新增文法"}
        </button>
      </div>

      <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center",marginBottom:12}}>
        <span style={{fontSize:12,color:T.textSub}}>分類：</span>
        {levels.map(l=>{
          const act = lv===l;
          const c = l==="全部" ? null : LC[l];
          return (
            <button key={l} onClick={()=>setLv(l)} style={{
              padding:"5px 14px",borderRadius:18,fontSize:12,cursor:"pointer",fontFamily:"sans-serif",
              fontWeight:act?700:400,transition:"all .15s",
              background:act?(c?c.bg:dark?"#2E2E2E":"#F9FAFB"):dark?"rgba(255,255,255,.06)":"rgba(255,255,255,.6)",
              border:act?`1.5px solid ${c?c.border:dark?"#555":"#D1D5DB"}`:`1px solid ${dark?"rgba(255,255,255,.1)":"rgba(0,0,0,.08)"}`,
              color:act?(c?c.text:dark?"#F5F5F5":"#374151"):dark?"#A0A0A0":"#666E7B",
            }}>{l} ({countOf(l)})</button>
          );
        })}
      </div>

      {adding && (
        <div style={{background:T.surface,border:`1px solid ${dark?"#3A3A3A":"#F9A8D4"}`,borderRadius:16,padding:16,marginBottom:14,display:"grid",gap:10}}>
          <div><p style={lbl}>句型 *</p><input style={input} value={form.pattern} onChange={e=>setForm(f=>({...f,pattern:e.target.value}))} placeholder="例：～わけにはいかない"/></div>
          <div><p style={lbl}>接續</p><input style={input} value={form.connect} onChange={e=>setForm(f=>({...f,connect:e.target.value}))} placeholder="例：動詞辭書形＋わけにはいかない"/></div>
          <div><p style={lbl}>中文意思 *</p><input style={input} value={form.meaning} onChange={e=>setForm(f=>({...f,meaning:e.target.value}))} placeholder="例：不能～（基於道理或責任）"/></div>
          <div><p style={lbl}>例句（選填）</p><input style={input} value={form.ja} onChange={e=>setForm(f=>({...f,ja:e.target.value}))} placeholder="日文例句"/></div>
          <div><input style={input} value={form.zh} onChange={e=>setForm(f=>({...f,zh:e.target.value}))} placeholder="中文翻譯"/></div>
          <div style={{display:"flex",gap:8,alignItems:"center"}}>
            <select value={form.level} onChange={e=>setForm(f=>({...f,level:e.target.value}))} style={{...input,width:"auto"}}>
              {["N5","N4","N3","N2","N1"].map(l=><option key={l}>{l}</option>)}
            </select>
            <button onClick={add} style={{marginLeft:"auto",background:"#EC4899",color:"#fff",border:"none",borderRadius:12,padding:"8px 20px",fontSize:13,cursor:"pointer",fontWeight:600}}>儲存 ✿</button>
          </div>
        </div>
      )}

      {grammar.length===0 && !adding && (
        <div style={{textAlign:"center",padding:"50px 10px",color:T.textSub,fontSize:14,lineHeight:1.8}}>
          <div style={{fontSize:34,marginBottom:8}}>📖</div>
          還沒有文法。傳文法書的照片給我，我會加進來；<br/>也可以按「+ 新增文法」自己加。
        </div>
      )}

      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))",gap:12}}>
        {grammar.length>0 && shown.length===0 && (
          <div style={{gridColumn:"1/-1",textAlign:"center",padding:"30px 10px",color:T.textSub,fontSize:13}}>✿ 還沒有 {lv} 的文法。</div>
        )}
        {shown.map(g=>{
          const c = LC[g.level] || LC.N2;
          const badge = srsBadge(g, dark);
          const isOpen = open[g.id];
          return (
            <div key={g.id} onClick={()=>setOpen(o=>({...o,[g.id]:!o[g.id]}))}
              style={{position:"relative",background:dark?"#1A1A1A":"#fff",border:`1px solid ${dark?"#2E2E2E":c.border}`,borderRadius:16,overflow:"hidden",cursor:"pointer",boxShadow:`0 4px 16px rgba(0,0,0,${dark?.2:.05})`}}>
              <div style={{height:4,background:`linear-gradient(90deg,${c.dot},${c.border})`}}/>
              <div style={{padding:"12px 14px"}}>
                <div style={{display:"flex",gap:5,marginBottom:8,alignItems:"center"}}>
                  <span style={{background:c.bg,color:c.text,border:`1px solid ${c.border}`,borderRadius:7,padding:"2px 8px",fontSize:10,fontWeight:700}}>{g.level}</span>
                  <span style={{background:badge.bg,color:badge.color,borderRadius:7,padding:"2px 8px",fontSize:10,fontWeight:600}}>{badge.label}</span>
                  <span style={{marginLeft:"auto",fontSize:10,color:T.textMuted}}>{isOpen?"▲ 收起":"▼ 展開"}</span>
                </div>
                <div lang="ja" style={{fontSize:20,fontWeight:700,color:dark?"#F5F5F5":"#1F2937",fontFamily:"'Noto Serif JP','Hiragino Mincho ProN',serif",lineHeight:1.4}}>{g.pattern}</div>
                <div style={{fontSize:13,fontWeight:600,color:dark?"#DDD":"#374151",marginTop:4}}>{g.meaning}</div>
                {gAddedDate(g) && <div style={{fontSize:10,color:T.textMuted,marginTop:6,textAlign:"right"}}>新增 {gAddedDate(g)}</div>}

                {isOpen && (
                  <div onClick={e=>e.stopPropagation()} style={{marginTop:10,display:"flex",flexDirection:"column",gap:8,cursor:"default"}}>
                    {g.connect && <div style={{fontSize:12,color:dark?c.border:c.text,background:dark?"rgba(255,255,255,.06)":c.bg,borderRadius:9,padding:"6px 9px"}}><b>接續</b>　{g.connect}</div>}
                    {(g.examples||[]).map((ex,i)=>(
                      <div key={i} style={{background:dark?"rgba(255,255,255,.06)":"#F9FAFB",borderRadius:9,padding:"7px 10px",borderLeft:`3px solid ${c.dot}`}}>
                        <div style={{display:"flex",gap:6,alignItems:"flex-start"}}>
                          <p lang="ja" style={{flex:1,fontSize:13,margin:"0 0 2px",lineHeight:1.6,color:dark?"#E5E5E5":"#1F2937"}}>{ex.ja}</p>
                          <button onClick={()=>speakText(ex.ja)} style={{background:"none",border:"none",cursor:"pointer",fontSize:13,padding:0}}>🔊</button>
                        </div>
                        {ex.kana && <p lang="ja" style={{fontSize:11,color:T.textSub,margin:"0 0 2px",lineHeight:1.5}}>{ex.kana}</p>}
                        <p style={{fontSize:11,color:T.textSub,margin:0}}>{ex.zh}</p>
                      </div>
                    ))}
                    {noteId===g.id ? (
                      <div>
                        <textarea autoFocus rows={3} value={noteTx} onChange={e=>setNoteTx(e.target.value)} placeholder="自己的筆記…" style={{...input,resize:"vertical"}}/>
                        <div style={{display:"flex",gap:6,justifyContent:"flex-end",marginTop:6}}>
                          <button onClick={()=>setNoteId(null)} style={{background:"none",border:`1px solid ${dark?"#444":"#E5E7EB"}`,borderRadius:10,padding:"5px 12px",fontSize:12,cursor:"pointer",color:T.textSub}}>取消</button>
                          <button onClick={()=>saveNote(g.id)} style={{background:"#EC4899",color:"#fff",border:"none",borderRadius:10,padding:"5px 12px",fontSize:12,cursor:"pointer"}}>儲存</button>
                        </div>
                      </div>
                    ) : g.note ? (
                      <div style={{fontSize:12,color:dark?"#DDD":"#374151",background:dark?"rgba(255,255,255,.06)":"#FFF7ED",borderRadius:9,padding:"6px 9px",whiteSpace:"pre-wrap"}}>📝 {g.note}</div>
                    ) : null}
                    <div style={{display:"flex",gap:12,alignItems:"center",marginTop:2}}>
                      <button onClick={()=>onAsk(g)} style={{background:"none",border:"none",padding:0,cursor:"pointer",fontSize:12,color:"#EC4899"}}>💬 問 AI</button>
                      <button onClick={()=>{setNoteId(g.id);setNoteTx(g.note||"");}} style={{background:"none",border:"none",padding:0,cursor:"pointer",fontSize:12,color:T.textSub}}>📝 {g.note?"改注記":"加注記"}</button>
                      <button onClick={()=>setDelId(g.id)} style={{marginLeft:"auto",background:"none",border:"none",padding:0,cursor:"pointer",fontSize:12,color:"#FCA5A5"}}>刪除</button>
                    </div>
                    {g.source && <div style={{fontSize:10,color:T.textMuted,textAlign:"right"}}>{g.source}</div>}
                  </div>
                )}
              </div>
              {delId===g.id && (
                <div onClick={e=>e.stopPropagation()} style={{position:"absolute",inset:0,background:dark?"rgba(15,15,15,.97)":"rgba(255,255,255,.97)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:10}}>
                  <p style={{fontSize:14,color:"#EF4444",margin:0}}>確定刪除「{g.pattern}」？</p>
                  <div style={{display:"flex",gap:8}}>
                    <button onClick={()=>del(g.id)} style={{background:"#EF4444",color:"#fff",border:"none",borderRadius:10,padding:"7px 16px",fontSize:13,cursor:"pointer"}}>刪除</button>
                    <button onClick={()=>setDelId(null)} style={{background:"none",border:`1px solid ${dark?"#444":"#E5E7EB"}`,borderRadius:10,padding:"7px 16px",fontSize:13,cursor:"pointer",color:T.textSub}}>取消</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
