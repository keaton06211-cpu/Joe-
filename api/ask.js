// 問 AI：把問題（和單字資料）交給 Gemini，回傳繁體中文的解說。
// 金鑰只放在 Vercel 的環境變數 GEMINI_API_KEY，不會出現在網頁或 repo 裡。
const MODELS = [
  process.env.GEMINI_MODEL || 'gemini-3.8-flash',
  process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
].filter((m, i, a) => m && a.indexOf(m) === i);

// 只接受這個 App 自己的網址送來的問題，避免別的網站用掉額度。
function allowedOrigin(req) {
  const src = req.headers.origin || req.headers.referer || '';
  let host = '';
  try { host = new URL(src).host; } catch { return false; }
  return host === 'joe-gamma-eight.vercel.app'
    || /^joe-[a-z0-9-]+-keaton06211-2832s-projects\.vercel\.app$/.test(host)
    || /^localhost(:\d+)?$/.test(host);
}

const SYSTEM = [
  '你是使用者的日文家教，使用者是母語為繁體中文、準備 JLPT N2 的台灣人。',
  '一律用繁體中文（台灣用語）回答，絕對不要用簡體字。日文例句後面附上平假名讀音和繁中翻譯。',
  '回答要簡潔、重點清楚，通常在 200 字以內；使用者要求詳細時再展開。',
  '不要用 Markdown 標題或表格，可以用簡單的條列。',
].join('\n');

function clip(s, n) { return String(s || '').slice(0, n); }

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method_not_allowed' }); }
  if (!allowedOrigin(req)) return res.status(403).json({ error: 'forbidden', message: '只能從單字 App 裡發問。' });
  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: 'no_key', message: '伺服器還沒設定 GEMINI_API_KEY，請到 Vercel 專案的 Environment Variables 加上。' });

  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch { body = {}; } }
  const question = clip(body.question, 1000).trim();
  if (!question) return res.status(400).json({ error: 'bad_request', message: '請輸入問題。' });
  const w = body.word || null;
  const history = Array.isArray(body.history) ? body.history.slice(-8) : [];

  const label = w && w.kind === 'grammar' ? '目前在看的文法句型' : '目前在看的單字';
  const context = w ? `${label}：${clip(w.word, 40)}${w.reading ? '（' + clip(w.reading, 80) + '）' : ''}${w.meaning ? '，意思：' + clip(w.meaning, 80) : ''}${w.pos ? '，詞性：' + clip(w.pos, 20) : ''}\n\n` : '';
  const contents = [
    ...history.map(h => ({ role: h.role === 'ai' ? 'model' : 'user', parts: [{ text: clip(h.text, 2000) }] })),
    { role: 'user', parts: [{ text: context + question }] },
  ];

  let lastStatus = 500;
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents,
          generationConfig: { temperature: 0.4, maxOutputTokens: 1024 },
        }),
      });
      if (r.status === 429 || r.status >= 500 || r.status === 404) { lastStatus = r.status; continue; }
      const data = await r.json();
      if (!r.ok) { console.error('[ask]', r.status, JSON.stringify(data).slice(0, 1000)); return res.status(502).json({ error: 'ai_error', message: 'AI 回答時發生錯誤，請再試一次。' }); }
      const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      if (!text) return res.status(502).json({ error: 'empty', message: 'AI 沒有回答，請換個問法再試。' });
      return res.status(200).json({ answer: text, model });
    } catch (e) {
      console.error('[ask]', model, String(e).slice(0, 500));
      lastStatus = 503;
    }
  }
  if (lastStatus === 429) return res.status(429).json({ error: 'quota', message: 'Gemini 免費額度暫時用完了，等一下再試。' });
  return res.status(503).json({ error: 'busy', message: 'Gemini 現在很忙，等一下再試。' });
};
