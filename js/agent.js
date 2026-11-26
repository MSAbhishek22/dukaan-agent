/*
 * Dukaan Agent — in-browser shop assistant for a small kirana store.
 *
 * What runs here: term-vector search (TF vectors + cosine similarity) over the
 * shop's catalogue file, quantity/unit parsing for Hinglish messages, stock
 * checks and order booking. No server, no model call. The same file runs in
 * the browser (window.DukaanAgent) and in Node (module.exports) so the bench
 * and the tests exercise exactly the code the page uses.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.DukaanAgent = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Spelling variants -> the token used in the catalogue names/aliases.
  const VARIANTS = {
    aata: 'atta', dudh: 'doodh', chaawal: 'chawal', cheeni: 'chini',
    shakkar: 'chini', sarson: 'sarso', ghi: 'ghee', ande: 'ande',
    saboon: 'sabun', chaay: 'chai', tel_: 'tel',
  };

  const STOPWORDS = new Set([
    'hai', 'kya', 'ka', 'ki', 'ke', 'ko', 'me', 'mein', 'hain', 'ho', 'hoga',
    'book', 'karo', 'kar', 'do', 'dena', 'de', 'dijiye', 'chahiye', 'lena',
    'le', 'batao', 'bata', 'bataiye', 'price', 'rate', 'kitne', 'kitna',
    'kitni', 'kaun', 'sa', 'sabse', 'sasta', 'cheapest', 'kal', 'subah',
    'aaj', 'shaam', 'sham', 'aur', 'and', 'please', 'ji', 'bhaiya', 'bhai',
    'wala', 'wali', 'wale', 'ek', 'the', 'a', 'an', 'is', 'there', 'you',
    'have', 'any', 'for', 'me', 'my', 'i', 'want', 'need', 'get', 'give',
    'available', 'milega', 'milta', 'milti', 'rakha', 'bhi', 'toh', 'tha',
    'karna', 'kr', 'krdo', 'order', 'mangwana', 'mangwa', 'la', 'lao',
    'bhej', 'bhejo', 'rakho', 'confirm', 'haan', 'ha', 'yes', 'ok', 'theek',
    'dam', 'daam', 'bhav', 'cost', 'per', 'hai?', 'stock', 'liye',
    // Unit words carry no item identity for search (quantities are parsed
    // separately), so they never enter the query vector.
    'kg', 'kilo', 'kilos', 'kilogram', 'gram', 'grams', 'gm', 'ml', 'l',
    'litre', 'liter', 'litres', 'liters', 'packet', 'packets', 'pack', 'pkt',
    'bag', 'bags', 'bottle', 'bottles', 'jar', 'jars', 'piece', 'pieces',
    'pc', 'pcs', 'dozen', 'darjan', 'tray', 'cup', 'cups',
  ]);

  const NUMWORDS = {
    ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5,
    chhe: 6, chhah: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11,
    barah: 12, aadha: 0.5, adha: 0.5, dedh: 1.5, dhai: 2.5, pauna: 0.75,
  };

  const UNIT_RE = /(\d+(?:\.\d+)?)\s*(kg|kilo|kilos|kilogram|g|gm|gram|grams|litre|liter|litres|liters|ml|l|packet|packets|pack|pkt|bag|bags|bottle|bottles|jar|jars|piece|pieces|pc|pcs|dozen|darjan|tray|cup|cups)?\b/;

  function tokenize(text) {
    return String(text).toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097F]+/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  }

  function mapVariant(tok) { return VARIANTS[tok] || tok; }

  // Parse a quantity + unit out of a message. Returns {value, unit} in the
  // raw unit spoken (kg, g, litre, ml, pack, ...) or null.
  function parseQuantity(text) {
    const raw = String(text).toLowerCase();
    // Word-numbers next to a unit: "do kilo", "aadha litre", "ek packet"
    const toks = tokenize(raw);
    for (let i = 0; i < toks.length - 1; i++) {
      const n = NUMWORDS[toks[i]];
      const u = toks[i + 1];
      if (n !== undefined && /^(kg|kilo|kilos|kilogram|g|gm|gram|grams|litre|liter|litres|liters|ml|l|packet|packets|pack|pkt|bag|bags|bottle|bottles|jar|jars|piece|pieces|pc|pcs|dozen|darjan|tray|cup|cups)$/.test(u)) {
        return { value: n, unit: u };
      }
    }
    const m = raw.match(UNIT_RE);
    if (m && m[1]) {
      const value = parseFloat(m[1]);
      const unit = m[2] || 'piece';
      // A bare number with no unit only counts if it is small and the message
      // is short (e.g. the reply "2" or "2 litre" to a quantity question).
      if (!m[2] && toks.length > 3) return null;
      return { value, unit };
    }
    // Bare word-number reply, e.g. "do" answering "kitna?"
    if (toks.length === 1 && NUMWORDS[toks[0]] !== undefined) {
      return { value: NUMWORDS[toks[0]], unit: 'piece' };
    }
    return null;
  }

  // Convert a spoken quantity into the item's own selling unit.
  function convertQty(q, item) {
    if (!q) return null;
    let v = q.value;
    const u = q.unit;
    if (item.unit === 'kg') {
      if (u === 'g' || u === 'gm' || u === 'gram' || u === 'grams') v = v / 1000;
      return round2(v);
    }
    if (item.unit === 'litre') {
      if (u === 'ml') v = v / 1000;
      return round2(v);
    }
    if (u === 'dozen' || u === 'darjan') v = v * 12;
    return v;
  }

  function round2(n) { return Math.round(n * 100) / 100; }

  function parseWhen(text) {
    const t = String(text).toLowerCase();
    if (/kal\s+subah|tomorrow\s+morning/.test(t)) return 'tomorrow morning';
    if (/\bkal\b|tomorrow/.test(t)) return 'tomorrow';
    if (/aaj\s+shaam|today\s+evening|is\s+shaam/.test(t)) return 'today evening';
    if (/shaam\s+ko|evening/.test(t)) return 'this evening';
    return 'today';
  }

  function buildVector(item) {
    const vec = new Map();
    const add = (tok, w) => {
      if (!tok || /^\d+$/.test(tok)) return;
      vec.set(tok, (vec.get(tok) || 0) + w);
    };
    tokenize(item.name).forEach(t => add(mapVariant(t), 1));
    tokenize(item.hindi || '').forEach(t => add(t, 1.5));
    (item.aliases || []).forEach(a => tokenize(a).forEach(t => add(mapVariant(t), 2)));
    tokenize(item.category).forEach(t => add(mapVariant(t), 0.5));
    let norm = 0;
    vec.forEach(w => { norm += w * w; });
    return { vec, norm: Math.sqrt(norm) || 1 };
  }

  function createAgent(items) {
    const docs = items.map(item => ({ item, ...buildVector(item) }));
    const stock = new Map(items.map(i => [i.id, i.stock]));
    const orders = [];
    let pending = null; // {kind:'qty'|'confirm', itemId, qty?}
    let orderSeq = 0;

    function search(text, limit) {
      const qTokens = tokenize(text).map(mapVariant)
        .filter(t => !STOPWORDS.has(t) && !/^\d+$/.test(t));
      const qVec = new Map();
      qTokens.forEach(t => qVec.set(t, (qVec.get(t) || 0) + 1));
      let qNorm = 0;
      qVec.forEach(w => { qNorm += w * w; });
      qNorm = Math.sqrt(qNorm) || 1;
      const lower = String(text).toLowerCase();
      const scored = docs.map(d => {
        let dot = 0;
        qVec.forEach((w, t) => { if (d.vec.has(t)) dot += w * d.vec.get(t); });
        let score = dot / (qNorm * d.norm);
        // Phrase bonus: the customer used a full alias or the item's name.
        for (const a of d.item.aliases || []) {
          if (a.length > 2 && lower.includes(a)) { score += 0.3; break; }
        }
        if (lower.includes(d.item.name.toLowerCase())) score += 0.3;
        return { item: d.item, score };
      }).filter(r => r.score > 0.05)
        .sort((a, b) => (b.score - a.score) ||
          ((stock.get(b.item.id) || 0) - (stock.get(a.item.id) || 0)) ||
          (a.item.price - b.item.price));
      return scored.slice(0, limit || 5);
    }

    function cheapest(text) {
      const hits = search(text, 30).filter(h => h.score > 0.12);
      if (!hits.length) return null;
      const bulk = hits.filter(h => h.item.unit === 'kg' || h.item.unit === 'litre');
      const pool = (bulk.length ? bulk : hits)
        .filter(h => (stock.get(h.item.id) || 0) > 0);
      if (!pool.length) return null;
      pool.sort((a, b) => a.item.price - b.item.price);
      return pool[0].item;
    }

    function book(lines, when, originalText) {
      orderSeq += 1;
      const orderLines = lines.map(l => ({
        itemId: l.item.id, name: l.item.name, qty: l.qty, unit: l.item.unit,
        price: l.item.price, amount: Math.round(l.item.price * l.qty),
      }));
      const order = {
        id: orderSeq,
        lines: orderLines,
        total: orderLines.reduce((s, l) => s + l.amount, 0),
        when: when || 'today',
        at: new Date().toISOString(),
        from: originalText || '',
      };
      lines.forEach(l => stock.set(l.item.id, (stock.get(l.item.id) || 0) - l.qty));
      orders.push(order);
      pending = null;
      return order;
    }

    function bookReply(order) {
      const lines = order.lines
        .map(l => `${l.qty} ${l.unit} ${l.name} — ₹${l.amount}`).join('; ');
      return {
        type: 'booked', order,
        reply: `Book ho gaya ji! Order #${order.id}: ${lines}. Total ₹${order.total}. ` +
          `Time: ${order.when}. Order dukaan ki aaj ki list me lag gaya hai — saaman ready rahega.`,
      };
    }

    function handle(rawText) {
      const text = String(rawText || '').trim();
      const lower = text.toLowerCase();

      // 1) Follow-up to a question the agent just asked.
      if (pending && pending.kind === 'confirm' &&
          /^(haan|ha|yes|ok|theek|book|kar do|kardo|kar dijiye)\b/.test(lower)) {
        const item = items.find(i => i.id === pending.itemId);
        const qty = pending.qty || 1;
        if (item && (stock.get(item.id) || 0) >= qty) {
          return bookReply(book([{ item, qty }], parseWhen(text), text));
        }
      }
      if (pending && pending.kind === 'qty') {
        const item = items.find(i => i.id === pending.itemId);
        // If the new message clearly names a DIFFERENT item, it is a fresh
        // message, not the quantity answer — do not book the pending item.
        const top = search(text, 1);
        const switches = top.length && top[0].score >= 0.35 && item && top[0].item.id !== item.id;
        if (!switches) {
          const q = parseQuantity(text);
          if (q && item) {
            const qty = convertQty(q, item);
            const left = stock.get(item.id) || 0;
            if (left <= 0) return outOfStock(item);
            if (qty > left) return insufficient(item, left);
            return bookReply(book([{ item, qty }], parseWhen(text), text));
          }
        }
        pending = null; // fall through and treat as a fresh message
      }

      const wantsCheapest = /sasta|cheapest|sabse kam|kam daam/.test(lower);
      const isPriceQ = /kitn|price|rate|daam|dam\b|bhav|cost|mehnga|mehenga/.test(lower);
      const isBookIntent = /book|order|chahiye|dena|bhej|mangwa|lena hai|le lo|kar do|kardo/.test(lower) &&
        !/hai kya/.test(lower);
      const isStockQ = /hai kya|hai\?|available|milega|rakha hai|stock/.test(lower) || /\?$/.test(lower);

      // 2) Multi-item order: "2 litre doodh aur 1 kg chini book kar do"
      const segments = text.split(/\baur\b|\band\b|,/).map(s => s.trim()).filter(Boolean);
      if (segments.length > 1 && isBookIntent) {
        const lines = [];
        let allFound = true;
        for (const seg of segments) {
          const hits = search(seg, 1);
          const q = parseQuantity(seg);
          if (!hits.length || hits[0].score < 0.15 || !q) { allFound = false; break; }
          const item = hits[0].item;
          const qty = convertQty(q, item);
          if ((stock.get(item.id) || 0) < qty) { allFound = false; break; }
          lines.push({ item, qty });
        }
        if (allFound && lines.length > 1) {
          return bookReply(book(lines, parseWhen(text), text));
        }
      }

      // 3) Cheapest question.
      if (wantsCheapest) {
        const item = cheapest(text);
        if (!item) return refusal();
        pending = { kind: 'qty', itemId: item.id };
        return {
          type: 'cheapest', item,
          reply: `Sabse sasta option: ${item.name} (${item.hindi}) — ₹${item.price} per ${item.unit}. ` +
            `Stock me ${stock.get(item.id)} ${item.unit} hai. Book karna hai to quantity bata dijiye.`,
        };
      }

      // 4) Find the item.
      const hits = search(text, 5);
      if (!hits.length || hits[0].score < 0.15) return refusal();
      const item = hits[0].item;
      const left = stock.get(item.id) || 0;
      if (left <= 0) return outOfStock(item);

      const q = parseQuantity(text);
      const qty = q ? convertQty(q, item) : null;

      // 5) Booking with a quantity — book it.
      if (isBookIntent && qty !== null) {
        if (qty > left) return insufficient(item, left);
        return bookReply(book([{ item, qty }], parseWhen(text), text));
      }
      // 6) Booking without a quantity — ask how much.
      if (isBookIntent && qty === null) {
        pending = { kind: 'qty', itemId: item.id };
        return {
          type: 'askqty', item,
          reply: `${item.name} — ₹${item.price} per ${item.unit}. Kitna book karun? ` +
            `(stock me ${left} ${item.unit} hai)`,
        };
      }
      // 7) Price question.
      if (isPriceQ) {
        return {
          type: 'price', item,
          reply: `${item.name} (${item.hindi}) ka rate ₹${item.price} per ${item.unit} hai ji. ` +
            `Stock me ${left} ${item.unit} hai. Book karna ho to quantity bata dijiye.`,
        };
      }
      // 8) Stock / general question.
      let extra = '';
      if (qty !== null) {
        if (qty <= left) {
          extra = ` ${qty} ${item.unit} ke liye kaafi hai. Book kar dun?`;
          pending = { kind: 'confirm', itemId: item.id, qty };
        } else {
          return insufficient(item, left);
        }
      } else {
        extra = ' Book karna ho to quantity bata dijiye.';
        pending = { kind: 'qty', itemId: item.id };
      }
      return {
        type: 'stock', item,
        reply: `Hai ji. ${item.name} (${item.hindi}) — ₹${item.price} per ${item.unit}. ` +
          `Stock me ${left} ${item.unit} hai.${extra}`,
      };

      function outOfStock(it) {
        // Suggest the closest in-stock alternative in the same category:
        // most shared name words first (Brown Bread -> White Bread), then stock.
        const words = new Set(tokenize(it.name).filter(t => !/^\d+$/.test(t)));
        const shared = d => tokenize(d.item.name).filter(t => words.has(t)).length;
        const alt = docs
          .filter(d => d.item.category === it.category && d.item.id !== it.id && (stock.get(d.item.id) || 0) > 0)
          .sort((a, b) => (shared(b) - shared(a)) ||
            ((stock.get(b.item.id) || 0) - (stock.get(a.item.id) || 0)))[0];
        pending = alt ? { kind: 'qty', itemId: alt.item.id } : null;
        return {
          type: 'outofstock', item: it,
          reply: `Maaf kijiye, ${it.name} abhi khatam hai.` +
            (alt ? ` Uski jagah ${alt.item.name} hai — ₹${alt.item.price} per ${alt.item.unit}. Chahiye to quantity bata dijiye.` : ''),
        };
      }
      function insufficient(it, lft) {
        pending = { kind: 'qty', itemId: it.id };
        return {
          type: 'insufficient', item: it,
          reply: `Maaf kijiye, ${it.name} sirf ${lft} ${it.unit} bacha hai. Utna book kar dun, ya kuch aur dun?`,
        };
      }
      function refusal() {
        pending = null;
        return {
          type: 'refusal',
          reply: 'Maaf kijiye, ye item hamari dukaan me nahi milta. Hamare paas atta, chawal, dal, ' +
            'doodh, tel, masale, namkeen aur roz ke ghar ka saaman milta hai. Kuch aur chahiye?',
        };
      }
    }

    return {
      handle, search, cheapest, orders,
      stockOf: id => stock.get(id) || 0,
      parseQuantity, convertQty, parseWhen,
    };
  }

  return { createAgent, parseQuantity, tokenize };
});
