import { useState, useEffect } from "react";

// 單字卡背面的相關圖片（預設 Wikimedia Commons，不用金鑰）。
// 第一次翻到背面才去找，找到的圖片網址存在單字卡上，之後不用再找。
// 抽象的字（例如 気を抜く、担う）伺服器會判斷「拍不出來」，就只顯示一行小字。
export const picOf = (w) => (!w.image && !w.picOff && Array.isArray(w.pics) && w.pics.length) ? w.pics[(w.picIdx||0) % w.pics.length] : null;

export default function CardPic({ word, active, dark, c, onUpdate }) {
  const [state, setState] = useState("idle");   // idle | loading | failed
  const needFetch = active && !word.image && !word.picOff && !Array.isArray(word.pics);

  useEffect(() => {
    if (!needFetch || state !== "idle") return;
    let gone = false;
    setState("loading");
    const qs = new URLSearchParams({ w: word.word, r: word.reading || "", m: word.meaning || "" });
    fetch(`/api/image?${qs}`)
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(d => { if (!gone) { onUpdate({ pics: (d.pics||[]).slice(0,6), picIdx: 0 }); setState("idle"); } })
      .catch(() => { if (!gone) setState("failed"); });   // no key yet / offline: try again next time, nothing saved
    return () => { gone = true; };
  }, [needFetch]);

  if (word.image) return null;
  const small = {fontSize:10,color:dark?c.border:c.text,opacity:dark?.8:.55,fontFamily:"sans-serif"};
  const btn = {background:"none",border:"none",padding:0,cursor:"pointer",fontSize:10,color:dark?c.border:c.text,opacity:dark?.9:.7,fontFamily:"sans-serif"};

  if (word.picOff) return (
    <div style={{flexShrink:0,marginBottom:6,textAlign:"right"}}>
      <button style={btn} onClick={e=>{e.stopPropagation();onUpdate({picOff:false});}}>🖼 顯示圖片</button>
    </div>
  );
  if (state === "loading") return <div style={{...small,flexShrink:0,marginBottom:6}}>🖼 找圖片中…</div>;
  if (!Array.isArray(word.pics)) return null;
  if (!word.pics.length) return <div style={{...small,flexShrink:0,marginBottom:6}}>🖼 這個字比較抽象，沒有適合的圖片</div>;

  const p = picOf(word);
  return (
    <div style={{flexShrink:0,marginBottom:7}}>
      <img src={p.src} alt={p.alt||word.word} loading="lazy"
        style={{width:"100%",height:110,objectFit:"cover",borderRadius:10,border:`1px solid ${dark?"#333":c.border}`,display:"block"}}/>
      <div style={{display:"flex",alignItems:"center",gap:8,marginTop:3}}>
        <a href={p.link} target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()}
          style={{...small,textDecoration:"none",flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.credit || `Photo: ${p.by} / Pexels`}</a>
        {word.pics.length>1 && <button style={btn} onClick={e=>{e.stopPropagation();onUpdate({picIdx:((word.picIdx||0)+1)%word.pics.length});}}>換一張</button>}
        <button style={btn} onClick={e=>{e.stopPropagation();onUpdate({picOff:true});}}>隱藏</button>
      </div>
    </div>
  );
}
