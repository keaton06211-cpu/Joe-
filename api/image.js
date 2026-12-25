// 單字卡背面的相關圖片。
// 1. 先請 Gemini 把單字轉成適合搜尋照片的英文關鍵字；抽象、拍不出來的字回 NONE，就不顯示圖片。
//    （沒有 GEMINI_API_KEY 時直接用日文單字搜尋。）
// 2. 預設到 Wikimedia Commons 找圖：免費、不用金鑰，每張圖會標作者和授權。
//    之後如果有 Pexels 金鑰，在 Vercel 設 IMAGE_SOURCE=pexels 和 PEXELS_API_KEY 就會改用 Pexels。
// 金鑰只放在 Vercel 的環境變數，不會出現在網頁或 repo 裡。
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

const UA = 'TangochoFlashcards/1.0 (personal study app on Vercel)';
const strip = (html) => String(html || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const FREE_LICENSE = /^(cc0|public domain|pd|cc[ -]by(-sa)?([ -]\d(\.\d)?)?)/i;

async function searchCommons(query) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2',
    generator: 'search', gsrnamespace: '6', gsrlimit: '12',
    gsrsearch: `${query} filetype:bitmap -map -logo -diagram -chart -flag -coat`,
    prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '640',
    iiextmetadatafilter: 'Artist|LicenseShortName',
  });
  const r = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
  if (!r.ok) throw new Error('commons ' + r.status);
  const data = await r.json();
  const pages = (data.query && data.query.pages) || [];
  return pages
    .sort((a, b) => (a.index || 0) - (b.index || 0))
    .map(p => {
      const ii = (p.imageinfo || [])[0] || {};
      const meta = ii.extmetadata || {};
      const license = strip(meta.LicenseShortName && meta.LicenseShortName.value);
      const author = strip(meta.Artist && meta.Artist.value).slice(0, 60) || '作者不明';
      return {
        src: ii.thumburl, link: ii.descriptionurl, mime: ii.mime, width: ii.width, license,
        by: author, alt: strip(p.title).replace(/^File:/, '').replace(/\.[a-z]+$/i, '').slice(0, 120),
        credit: `${author} / ${license} / Wikimedia Commons`,
      };
    })
    .filter(p => p.src && /^https:\/\/upload\.wikimedia\.org\//.test(p.src)
      && /^https:\/\/commons\.wikimedia\.org\//.test(p.link || '')
      && /^image\/(jpeg|png|webp)$/.test(p.mime || '') && (p.width || 0) >= 400
      && FREE_LICENSE.test(p.license))
    .slice(0, 6)
    .map(({ mime, width, license, ...rest }) => rest);
}

async function searchPexels(query, locale) {
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=6&orientation=landscape&locale=${locale}`;
  const r = await fetch(url, { headers: { Authorization: process.env.PEXELS_API_KEY } });
  if (!r.ok) throw new Error('pexels ' + r.status);
  const data = await r.json();
  return (data.photos || []).map(p => ({
    src: p.src && (p.src.medium || p.src.large),
    by: clip(p.photographer, 60), link: p.url, alt: clip(p.alt, 120),
    credit: `Photo: ${clip(p.photographer, 60)} / Pexels`,
  })).filter(p => p.src && /^https:\/\/images\.pexels\.com\//.test(p.src) && /^https:\/\/www\.pexels\.com\//.test(p.link || ''));
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'method_not_allowed' }); }
  if (!allowedOrigin(req)) return res.status(403).json({ error: 'forbidden' });

  const word = clip(req.query.w, 40).trim();
  const reading = clip(req.query.r, 40).trim();
  const meaning = clip(req.query.m, 80).trim();
  if (!word) return res.status(400).json({ error: 'bad_request' });

  const usePexels = process.env.IMAGE_SOURCE === 'pexels' && process.env.PEXELS_API_KEY;
  let query = await photoQuery(word, reading, meaning);
  let ai = true;
  if (query === '') {
    res.setHeader('Cache-Control', 'public, s-maxage=2592000');
    return res.status(200).json({ pics: [], abstract: true });
  }
  if (query === null) { query = word; ai = false; }   // no Gemini: search the Japanese word itself

  try {
    const pics = usePexels ? await searchPexels(query, ai ? 'en-US' : 'ja-JP') : await searchCommons(query);
    // Without Gemini a miss may only mean the Japanese search found nothing: don't let the card remember it.
    if (!pics.length && !ai) return res.status(503).json({ error: 'no_result_without_ai' });
    res.setHeader('Cache-Control', 'public, s-maxage=604800');
    return res.status(200).json({ pics, query, source: usePexels ? 'pexels' : 'commons' });
  } catch (e) {
    console.error('[image]', e && e.message);
    return res.status(502).json({ error: 'image_error' });
  }
};
