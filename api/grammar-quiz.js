// 文法 AI 出題：把使用者自己的文法卡交給 Gemini，出 JLPT 風格的排序題和選擇題。
// 題目在伺服器檢查過格式、把選項打亂後才回傳；金鑰只放在 Vercel 的環境變數 GEMINI_API_KEY。
const MODELS = [
  process.env.GEMINI_MODEL || 'gemini-3.8-flash',
  process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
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
// Compare patterns without ～, spaces or brackets, so 「とあって」 matches 「～とあって」.
const norm = (s) => String(s || '').replace(/[～〜~\s（）()]/g, '');
// Key for "same question": the full sentence without spaces or punctuation.
const qKey = (s) => String(s || '').replace(/[\s、。，．,.!?！？「」『』（）()・…]/g, '');

function shuffle(a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

const SYSTEM = [
  '你是 JLPT 日文文法出題老師，學生是母語為繁體中文的台灣人。',
  '所有中文一律用繁體中文（台灣用語），絕對不要用簡體字。',
  '只能針對學生提供的文法句型出題，每題的 pattern 欄位要原樣寫出那個句型。',
  '日文要自然、符合該句型的 JLPT 等級，每題只能有一個正確答案。',
].join('\n');

function buildPrompt(items, count, type, avoid) {
  const list = items.map((g, i) => `${i + 1}. ${g.pattern}【${g.level || ''}】 接續：${g.connect || '（未提供）'}；意思：${g.meaning || ''}${g.example ? '；例句：' + g.example : ''}`).join('\n');
  const kind = type === 'order' ? '全部出排序題（type = "order"）'
    : type === 'choice' ? '全部出選擇題（type = "choice"）'
    : '排序題（type = "order"）和選擇題（type = "choice"）大約各半，交錯出現';
  return [
    `請根據下面這些文法句型，出 ${count} 題。${kind}。盡量每題考不同的句型；句型不夠時可以重複，但例句要不同。`,
    '',
    '學生的文法句型：',
    list,
    '',
    '排序題（JLPT 「文の組み立て」）：',
    '- 一個完整的日文句子，中間挖掉連續 4 個空格，四個空格依序由 pieces 的 4 個片段填滿（pieces 要照「正確順序」排列）。',
    '- sentenceBefore 是空格前的文字，sentenceAfter 是空格後的文字（可以是空字串），sentenceBefore + pieces 依序相接 + sentenceAfter 必須等於 full。',
    '- 考的句型要出現在 pieces 裡（可以和前後詞一起切成片段），片段長度要接近，排列方式只能有一種是對的。',
    '- starPos 是 ★ 所在的空格位置（1 到 4）。',
    '',
    '選擇題（JLPT 「文法形式の判断」）：',
    '- stem 是挖了一個空格的日文句子，空格寫成「＿＿＿」。',
    '- options 是 4 個選項，其中一個是考的句型（必要時可變化成句中正確的形），另外 3 個是容易混淆的其他文法；answer 是正確選項的索引（0 到 3）。',
    '- full 是填入正確答案後的完整句子。',
    '',
    '每題都要有：full（完整句子）、kana（full 的全平假名讀音）、zh（full 的繁體中文翻譯）、explain（繁體中文解說，60 字以內，說明為什麼選這個、接續或意思的重點；排序題要說明排列的理由）。',
    '用到的欄位以外請給空字串或空陣列。',
    ...(avoid.length ? ['', '學生已經做過下面這些題目的句子，不要再出相同或幾乎一樣的句子，請換新的情境和例句：', ...avoid.map(a => '- ' + a)] : []),
  ].join('\n');
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ['order', 'choice'] },
          pattern: { type: 'STRING' },
          sentenceBefore: { type: 'STRING' },
          sentenceAfter: { type: 'STRING' },
          pieces: { type: 'ARRAY', items: { type: 'STRING' } },
          starPos: { type: 'INTEGER' },
          stem: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
          answer: { type: 'INTEGER' },
          full: { type: 'STRING' },
          kana: { type: 'STRING' },
          zh: { type: 'STRING' },
          explain: { type: 'STRING' },
        },
        required: ['type', 'pattern', 'full', 'kana', 'zh', 'explain'],
      },
    },
  },
  required: ['questions'],
};

// Checks one question from Gemini and turns it into what the app shows; returns null if it is broken.
function normalize(q, byNorm) {
  if (!q || typeof q !== 'object') return null;
  const target = byNorm.get(norm(q.pattern));
  if (!target) return null;
  const base = {
    pattern: target.pattern, level: target.level || '',
    full: clip(q.full, 300), kana: clip(q.kana, 400), zh: clip(q.zh, 300), explain: clip(q.explain, 300),
  };
  if (!base.full || !base.explain) return null;
  if (q.type === 'order') {
    const pieces = Array.isArray(q.pieces) ? q.pieces.map(p => clip(p, 40).trim()) : [];
    const star = Number(q.starPos);
    if (pieces.length !== 4 || pieces.some(p => !p) || new Set(pieces).size !== 4) return null;
    if (!(star >= 1 && star <= 4)) return null;
    const before = clip(q.sentenceBefore, 200), after = clip(q.sentenceAfter, 200);
    if (qKey(before + pieces.join('') + after) !== qKey(base.full)) return null;
    const options = shuffle(pieces);
    return { ...base, type: 'order', before, after, starPos: star, options,
      order: pieces.map(p => options.indexOf(p)), answerText: pieces[star - 1] };
  }
  if (q.type === 'choice') {
    const opts = Array.isArray(q.options) ? q.options.map(o => clip(o, 40).trim()) : [];
    const ans = Number(q.answer);
    if (opts.length !== 4 || opts.some(o => !o) || new Set(opts).size !== 4) return null;
    if (!(Number.isInteger(ans) && ans >= 0 && ans <= 3)) return null;
    let stem = clip(q.stem, 300).replace(/(_{2,}|＿{1,}|（\s*）|\(\s*\))/, '＿＿＿');
    if (!stem.includes('＿＿＿')) return null;
    return { ...base, type: 'choice', stem, options: shuffle(opts), answerText: opts[ans] };
  }
  return null;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method_not_allowed' }); }
  if (!allowedOrigin(req)) return res.status(403).json({ error: 'forbidden', message: '只能從單字 App 裡出題。' });
  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: 'no_key', message: '伺服器還沒設定 GEMINI_API_KEY，請到 Vercel 專案的 Environment Variables 加上。' });

  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch { body = {}; } }
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 12)
    .map(g => ({ pattern: clip(g && g.pattern, 60).trim(), connect: clip(g && g.connect, 120), meaning: clip(g && g.meaning, 120),
      level: /^N[1-5]$/.test(g && g.level) ? g.level : '', example: clip(g && g.example, 150) }))
    .filter(g => g.pattern);
  if (!items.length) return res.status(400).json({ error: 'bad_request', message: '沒有可以出題的文法。' });
  const count = Math.min(10, Math.max(1, parseInt(body.count, 10) || 5));
  const type = ['order', 'choice'].includes(body.type) ? body.type : 'mix';
  const byNorm = new Map(items.map(g => [norm(g.pattern), g]));
  // Sentences of questions already done: listed in the prompt, and any that still come back are dropped.
  const avoid = (Array.isArray(body.avoid) ? body.avoid : []).slice(-120).map(a => clip(a, 100).trim()).filter(Boolean);
  const done = new Set(avoid.map(qKey));

  let lastStatus = 500;
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: 'user', parts: [{ text: buildPrompt(items, count + 3, type, avoid) }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 16000, responseMimeType: 'application/json', responseSchema: SCHEMA },
        }),
      });
      if (r.status === 429 || r.status >= 500 || r.status === 404) { lastStatus = r.status; continue; }
      const data = await r.json();
      if (!r.ok) { console.error('[grammar-quiz]', model, r.status, JSON.stringify(data).slice(0, 1000)); lastStatus = 502; continue; }
      const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim()
        .replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
      let parsed = null;
      try { parsed = JSON.parse(text); } catch { console.error('[grammar-quiz] bad json', model, text.slice(0, 300)); lastStatus = 502; continue; }
      const questions = (Array.isArray(parsed && parsed.questions) ? parsed.questions : [])
        .map(q => normalize(q, byNorm)).filter(Boolean)
        .filter(q => { const k = qKey(q.full); if (done.has(k)) return false; done.add(k); return true; })
        .slice(0, count);
      if (!questions.length) { lastStatus = 502; continue; }
      return res.status(200).json({ questions, model });
    } catch (e) {
      console.error('[grammar-quiz]', model, String(e).slice(0, 500));
      lastStatus = 503;
    }
  }
  if (lastStatus === 429) return res.status(429).json({ error: 'quota', message: 'Gemini 免費額度暫時用完了，等一下再試。' });
  if (lastStatus === 502) return res.status(502).json({ error: 'ai_error', message: 'AI 出的題目格式不對，請再按一次「出題」。' });
  return res.status(503).json({ error: 'busy', message: 'Gemini 現在很忙，等一下再試。' });
};
