import { useState, useRef, useEffect } from "react";

// 問 AI：每張單字卡、文法卡都可以打開，也有一個不綁單字的總問答框。
// 問題送到 /api/ask（Vercel 伺服器端呼叫 Gemini），金鑰不在網頁裡。
const WORD_CHIPS    = ["用法和例句", "和近義詞的差別", "常見搭配", "怎麼記比較好"];
const GRAMMAR_CHIPS = ["再給我兩個例句", "和相似文法的差別", "接續方式的注意點", "考試常見陷阱"];
const FREE_CHIPS    = ["幫我出 3 題 N2 單字題", "這兩個字差在哪：", "這句話自然嗎："];

export default function AskAI({ item, dark, T, onClose, onSaveNote }) {
  const [msgs,  setMsgs]  = useState([]);      // [{role:"user"|"ai", text}]
  const [input, setInput] = useState("");
  const [busy,  setBusy]  = useState(false);
  const [err,   setErr]   = useState("");
  const [saved, setSaved] = useState({});
  const listRef = useRef(null);

  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); }, [msgs, busy]);

  const isGrammar = item?.kind === "grammar";
  const chips = !item ? FREE_CHIPS : isGrammar ? GRAMMAR_CHIPS : WORD_CHIPS;
  const title = !item ? "💬 問 AI" : `💬 問 AI：${item.word}`;

  async function send(text) {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    // A chip that ends with "：" only starts the question; let the user finish it.
    if (text && /：$/.test(text)) { setInput(text); return; }
    setErr(""); setInput("");
    const history = msgs.slice(-8);
    setMsgs(m => [...m, { role: "user", text: q }]);
    setBusy(true);
    try {
      const r = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, word: item || null, history }),
      });
      let data = {};
      try { data = await r.json(); } catch {}
      if (!r.ok || !data.answer) throw new Error(data.message || (r.status === 404 ? "這個版本還沒有問 AI 的伺服器功能。" : "AI 沒有回應，請再試一次。"));
      setMsgs(m => [...m, { role: "ai", text: data.answer }]);
    } catch (e) {
      setErr(navigator.onLine === false ? "沒有網路，連上後再試。" : (e.message || "AI 沒有回應，請再試一次。"));
      setMsgs(m => m.slice(0, -1));
      setInput(q);
    } finally { setBusy(false); }
  }

  const pink = dark ? "#F9A8D4" : "#831843";
  return (
    <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.4)",zIndex:996,display:"flex",alignItems:"flex-end",justifyContent:"center",padding:"16px 12px"}}>
      <div onClick={e=>e.stopPropagation()} style={{background:T.modalBg,borderRadius:20,width:"100%",maxWidth:480,height:"min(80vh,620px)",display:"flex",flexDirection:"column",boxShadow:"0 8px 32px rgba(0,0,0,.25)",fontFamily:"sans-serif",overflow:"hidden"}}>
        <div style={{padding:"14px 16px 10px",borderBottom:`1px solid ${dark?"#333":"#FCE7F3"}`,display:"flex",alignItems:"center",gap:8}}>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontSize:15,fontWeight:700,color:pink,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{title}</div>
            {item && <div style={{fontSize:11,color:T.textSub,marginTop:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{[item.reading, item.meaning].filter(Boolean).join(" · ")}</div>}
          </div>
          <button onClick={onClose} aria-label="關閉" style={{background:"none",border:"none",fontSize:20,cursor:"pointer",color:T.textSub}}>✕</button>
        </div>

        <div ref={listRef} style={{flex:1,overflowY:"auto",padding:"12px 14px",display:"flex",flexDirection:"column",gap:10}}>
          {msgs.length===0 && (
            <div style={{fontSize:13,color:T.textSub,lineHeight:1.7}}>
              {item ? `想知道「${item.word}」的什麼？點下面的按鈕或自己打問題。` : "任何日文問題都可以問，例如兩個字的差別、一句話自然不自然。"}
            </div>
          )}
          {msgs.map((m,i)=>(
            <div key={i} style={{alignSelf:m.role==="user"?"flex-end":"flex-start",maxWidth:"88%"}}>
              <div style={{background:m.role==="user"?"#EC4899":(dark?"#2A2A2A":"#F9FAFB"),color:m.role==="user"?"#fff":T.text,borderRadius:14,padding:"8px 12px",fontSize:14,lineHeight:1.65,whiteSpace:"pre-wrap",wordBreak:"break-word",border:m.role==="user"?"none":`1px solid ${dark?"#3A3A3A":"#E5E7EB"}`}}>{m.text}</div>
              {m.role==="ai" && onSaveNote && (
                <button onClick={()=>{ onSaveNote(m.text); setSaved(s=>({...s,[i]:true})); }} disabled={saved[i]}
                  style={{marginTop:4,background:"none",border:"none",padding:0,fontSize:11,cursor:saved[i]?"default":"pointer",color:saved[i]?T.textSub:"#EC4899"}}>
                  {saved[i] ? "✓ 已存進注記" : "📝 存進注記"}
                </button>
              )}
            </div>
          ))}
          {busy && <div style={{alignSelf:"flex-start",fontSize:13,color:T.textSub}}>AI 思考中…</div>}
          {err && <div style={{fontSize:12,color:"#EF4444",background:dark?"#2A1A1A":"#FEF2F2",borderRadius:10,padding:"8px 10px"}}>{err}</div>}
        </div>

        <div style={{padding:"8px 12px 12px",borderTop:`1px solid ${dark?"#333":"#FCE7F3"}`}}>
          <div style={{display:"flex",gap:6,overflowX:"auto",paddingBottom:8}}>
            {chips.map(c=>(
              <button key={c} onClick={()=>send(c)} disabled={busy}
                style={{flexShrink:0,background:dark?"#2A2A2A":"#FDF2F8",border:`1px solid ${dark?"#444":"#F9A8D4"}`,borderRadius:14,padding:"5px 10px",fontSize:12,cursor:"pointer",color:dark?"#F9A8D4":"#9D174D",whiteSpace:"nowrap"}}>{c}</button>
            ))}
          </div>
          <div style={{display:"flex",gap:8}}>
            <textarea value={input} onChange={e=>setInput(e.target.value)} rows={1} placeholder="輸入問題…"
              onKeyDown={e=>{ if (e.key==="Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
              style={{flex:1,resize:"none",borderRadius:12,border:`1px solid ${dark?"#444":"#F9A8D4"}`,padding:"9px 10px",fontSize:14,background:dark?"#111":"#fff",color:T.text,fontFamily:"sans-serif"}}/>
            <button onClick={()=>send()} disabled={busy||!input.trim()}
              style={{background:"#EC4899",color:"#fff",border:"none",borderRadius:12,padding:"0 16px",fontSize:14,cursor:"pointer",fontWeight:600,opacity:busy||!input.trim()?.5:1}}>送出</button>
          </div>
        </div>
      </div>
    </div>
  );
}
