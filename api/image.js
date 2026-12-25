// 單字卡背面的相關圖片。
// 1. 先請 Gemini 把單字轉成適合搜尋照片的英文關鍵字；抽象、拍不出來的字回 NONE，就不顯示圖片。
// 2. 再用 Pexels 免費圖庫搜尋照片（需要 PEXELS_API_KEY，免費註冊）。
// 兩把金鑰都只放在 Vercel 的環境變數，不會出現在網頁或 repo 裡。
const MODELS = [
  process.env.GEMINI_MODEL || 'gemini-3.8-flash',
  process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
].filter((m, i, a) => m && a.indexOf(m) === i);

function allowedOrigin(req) {
  const src = req.headers.origin || req.headers.referer || '';
  let host = '';
  try { host = new URL(src).host; } catch { return false; }
  return host === 'joe-gamma-eight.vercel.app'
    || /^joe-[a-z0-9-]+-keaton06211-2832s-projects\.vercel\.app$/.test(host)
    || /^localhost(:\d+)?$/.test(host);
}

function clip(s, n) { return String(s || '').slice(0, n); }

// Returns an English photo query, "" when the word can't be pictured, or null when Gemini isn't available.
async function photoQuery(word, reading, meaning) {
  if (!process.env.GEMINI_API_KEY) return null;
  const prompt = [
    'You pick stock-photo search terms for a Japanese vocabulary flashcard.',
    `Word: ${word} (${reading}). Meaning in Chinese: ${meaning || 'unknown'}.`,
    'Reply with ONE short English search query (1 to 4 words) for a photo that clearly shows this word,',
    'or reply NONE if the word is abstract and no photo would show its meaning (grammar words, feelings without a clear scene, abstract verbs).',
    'Reply with the query or NONE only.',
  ].join('\n');
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0, maxOutputTokens: 30 } }),
      });
      if (r.status === 429 || r.status >= 500 || r.status === 404) continue;
      if (!r.ok) return null;
      const data = await r.json();
      const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      const q = text.split('\n')[0].replace(/["'`.]/g, '').trim();
      if (!q || /^none$/i.test(q)) return '';
      return clip(q, 60);
    } catch { /* try next model */ }
  }
  return null;
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'method_not_allowed' }); }
  if (!allowedOrigin(req)) return res.status(403).json({ error: 'forbidden' });
  if (!process.env.PEXELS_API_KEY) return res.status(500).json({ error: 'no_key', message: '伺服器還沒設定 PEXELS_API_KEY。' });

  const word = clip(req.query.w, 40).trim();
  const reading = clip(req.query.r, 40).trim();
  const meaning = clip(req.query.m, 80).trim();
  if (!word) return res.status(400).json({ error: 'bad_request' });

  let query = await photoQuery(word, reading, meaning);
  let locale = 'en-US';
  if (query === '') {
    res.setHeader('Cache-Control', 'public, s-maxage=2592000');
    return res.status(200).json({ pics: [], abstract: true });
  }
  if (query === null) { query = word; locale = 'ja-JP'; }   // no Gemini: search the Japanese word itself

  try {
    const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=6&orientation=landscape&locale=${locale}`;
    const r = await fetch(url, { headers: { Authorization: process.env.PEXELS_API_KEY } });
    if (r.status === 429) return res.status(429).json({ error: 'busy', message: '圖片查詢太頻繁，晚點再試。' });
    if (!r.ok) { console.error('[image]', r.status); return res.status(502).json({ error: 'image_error' }); }
    const data = await r.json();
    const pics = (data.photos || []).map(p => ({
      src: p.src && (p.src.medium || p.src.large),
      by: clip(p.photographer, 60),
      link: p.url,
      alt: clip(p.alt, 120),
    })).filter(p => p.src && /^https:\/\/images\.pexels\.com\//.test(p.src) && /^https:\/\/www\.pexels\.com\//.test(p.link || ''));
    res.setHeader('Cache-Control', 'public, s-maxage=604800');
    return res.status(200).json({ pics, query });
  } catch (e) {
    console.error('[image]', e && e.message);
    return res.status(502).json({ error: 'image_error' });
  }
};
