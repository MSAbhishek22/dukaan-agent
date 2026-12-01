/*
 * Dukaan Agent — in-browser shop assistant for a small kirana store.
 *
 * What runs here: term-vector search (TF vectors + cosine similarity) over the
 * shop's catalogue file, quantity/unit parsing for Hinglish messages, stock
 * checks and order booking. No server, no model call. The same file runs in
 * the browser (window.DukaanAgent) and in Node (module.exports) so the bench
 * and the tests exercise exactly the code the page uses.
 *
 * Input paths (all feed the same matcher/booking code): typed text, a voice
 * transcript (the page's speech recognition produces plain text, which is
 * handled exactly like typing), a pasted multi-line list (one item per line),
 * and Devanagari script — a word-level alias layer (DEV2ROM below) turns
 * Devanagari words into the roman words the catalogue is indexed by, and the
 * reply is then written back in Devanagari.
 *
 * Money rule: an order whose total is above APPROVAL_THRESHOLD is NOT booked.
 * It waits in the owner's list until the owner approves it; only then does
 * stock move. Every outgoing reply that carries an order passes
 * checkOutgoing — a rules check (not a model): each priced line must exist
 * in the catalogue, the amounts and total must add up, and nothing may be
 * promised beyond the stock on the shelf.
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
    shakkar: 'chini', sarson: 'sarso', ghi: 'ghee', ande: 'ande', anda: 'ande',
    saboon: 'sabun', chaay: 'chai', tel_: 'tel',
  };

  // Orders above this total (in rupees) wait for the owner's approval
  // instead of booking. The rule is printed on the page, next to the chat.
  const APPROVAL_THRESHOLD = 500;

  /* ------------------------------------------------------------------ *
   * Devanagari alias layer.
   *
   * Customers also write in Devanagari ("२ किलो आटा बुक करो"). The catalogue
   * is indexed by roman words (plus each item's Devanagari name as a weak
   * vector token), so a Devanagari message used to score under the match
   * threshold and get a refusal. This map turns the Devanagari words a
   * customer would actually use — the catalogue's own item words (from the
   * items' Hindi names), plus intent words, number words and units — into
   * the roman words the matcher knows. Devanagari digits become ASCII.
   * Words outside the map pass through unchanged and can still match an
   * item's Devanagari name token in its vector.
   * ------------------------------------------------------------------ */
  const DEV_DIGITS = {
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
    '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  };

  const DEV2ROM = {
    // intent / grammar words
    है: 'hai', हैं: 'hain', क्या: 'kya', चाहिए: 'chahiye', बुक: 'book',
    करो: 'karo', कर: 'kar', दो: 'do', देना: 'dena', दे: 'de', दीजिए: 'dijiye',
    लीजिए: 'lijiye', लेना: 'lena', कितना: 'kitna', कितने: 'kitne', कितनी: 'kitni',
    का: 'ka', की: 'ki', के: 'ke', को: 'ko', में: 'me', और: 'aur', भी: 'bhi',
    सबसे: 'sabse', सस्ता: 'sasta', सस्ती: 'sasta', कौन: 'kaun', सा: 'sa', सी: 'si',
    दाम: 'dam', रेट: 'rate', भाव: 'bhav', प्राइस: 'price', कल: 'kal', सुबह: 'subah',
    आज: 'aaj', शाम: 'shaam', जी: 'ji', हाँ: 'haan', हां: 'haan', ठीक: 'theek',
    नहीं: 'nahin', नही: 'nahin', अभी: 'abhi', बचा: 'bacha', सिर्फ: 'sirf',
    वाला: 'wala', वाली: 'wali', वाले: 'wale', बताओ: 'batao', बताइए: 'bataiye',
    मिलेगा: 'milega', मिलता: 'milta', मिलती: 'milti', रखा: 'rakha', होगा: 'hoga',
    ये: 'ye', कुछ: 'kuch', कोई: 'koi', दुकान: 'dukaan', सामान: 'saaman',
    ऑर्डर: 'order', लिस्ट: 'list', मंज़ूरी: 'manzoori', मंजूरी: 'manzoori',
    इंतज़ार: 'intezaar', भैया: 'bhaiya', भाई: 'bhai',
    // number words
    एक: 'ek', तीन: 'teen', चार: 'char', पाँच: 'paanch', पांच: 'paanch',
    छह: 'chhe', सात: 'saat', आठ: 'aath', नौ: 'nau', दस: 'das',
    ग्यारह: 'gyarah', बारह: 'barah', आधा: 'aadha', डेढ़: 'dedh', ढाई: 'dhai',
    पौना: 'pauna',
    // units
    किलो: 'kilo', किलोग्राम: 'kilogram', ग्राम: 'gram', लीटर: 'litre',
    पैकेट: 'packet', पैक: 'pack', बोतल: 'bottle', दर्जन: 'darjan', ट्रे: 'tray',
    डिब्बा: 'dibba',
    // catalogue item words (from the items' Hindi names + common usage)
    आटा: 'atta', आशीर्वाद: 'aashirvaad', फॉर्च्यून: 'fortune', मैदा: 'maida',
    बेसन: 'besan', सूजी: 'suji', बासमती: 'basmati', चावल: 'chawal',
    इंडिया: 'india', गेट: 'gate', सोना: 'sona', मसूरी: 'masoori', पोहा: 'poha',
    दलिया: 'dalia', ब्राउन: 'brown', राइस: 'rice', ओट्स: 'oats',
    कॉर्नफ्लेक्स: 'cornflakes', म्यूसली: 'muesli', अरहर: 'arhar', दाल: 'dal',
    मूंग: 'moong', साबुत: 'sabut', चना: 'chana', काबुली: 'kabuli', काला: 'kala',
    मसूर: 'masoor', उड़द: 'urad', राजमा: 'rajma', लोबिया: 'lobia', सोया: 'soya',
    चंक्स: 'chunks', मटर: 'matar', मिक्स: 'mix', खिचड़ी: 'khichdi', सत्तू: 'sattu',
    अमूल: 'amul', दूध: 'doodh', खुला: 'khula', खुली: 'khuli', गोल्ड: 'gold',
    दही: 'dahi', पनीर: 'paneer', मक्खन: 'makkhan', चीज़: 'cheese', स्लाइस: 'slice',
    ब्रेड: 'bread', अंडे: 'ande', अंडा: 'anda', क्रीम: 'cream', लस्सी: 'lassi',
    छाछ: 'chaas', मिल्क: 'milk', पाउडर: 'powder', सरसों: 'sarso', तेल: 'tel',
    सूरजमुखी: 'surajmukhi', मूंगफली: 'moongphali', घी: 'ghee', देसी: 'desi',
    डालडा: 'dalda', जैतून: 'jaitoon', नारियल: 'nariyal', तिल: 'til',
    सोयाबीन: 'soyabean', ब्रान: 'bran', जार: 'jar', टाटा: 'tata', नमक: 'namak',
    हल्दी: 'haldi', लाल: 'lal', मिर्च: 'mirch', धनिया: 'dhania', गरम: 'garam',
    मसाला: 'masala', जीरा: 'jeera', राई: 'rai', काली: 'kali', इलायची: 'elaichi',
    लौंग: 'laung', अमचूर: 'amchur', चाट: 'chaat', किचन: 'kitchen', किंग: 'king',
    बिरयानी: 'biryani', हींग: 'hing', चीनी: 'chini', शुगर: 'sugar', गुड़: 'gud',
    बूरा: 'bura', चाय: 'chai', रेड: 'red', लेबल: 'label', चायपत्ती: 'chaipatti',
    ग्रीन: 'green', टी: 'tea', नेस्कैफे: 'nescafe', ब्रू: 'bru', कॉफ़ी: 'coffee',
    बोर्नविटा: 'bournvita', हॉर्लिक्स: 'horlicks', शहद: 'shahad', मिश्री: 'mishri',
    आइसिंग: 'icing', गुड: 'good', डे: 'day', मैरी: 'marie', आलू: 'aloo',
    भुजिया: 'bhujia', नमकीन: 'namkeen', मैगी: 'maggi', सिंगल: 'single',
    पास्ता: 'pasta', मखाना: 'makhana', काजू: 'kaju', बादाम: 'badam',
    किशमिश: 'kishmish', चिप्स: 'chips', चॉकलेट: 'chocolate', साबुन: 'sabun',
    डव: 'dove', डेटॉल: 'dettol', शैम्पू: 'shampoo', हेड: 'head', एंड: 'and',
    शोल्डर्स: 'shoulders', कोलगेट: 'colgate', टूथब्रश: 'toothbrush',
    पैराशूट: 'parachute', नवरत्न: 'navratna', फेयर: 'fair', लवली: 'lovely',
    पॉन्ड्स: 'ponds', हैंडवॉश: 'handwash', सैनिटरी: 'sanitary', पैड: 'pad',
    शेविंग: 'shaving', हेयर: 'hair', कलर: 'colour', सर्फ: 'surf', एक्सेल: 'excel',
    टाइड: 'tide', रिन: 'rin', बार: 'bar', विम: 'vim', जेल: 'gel', हार्पिक: 'harpic',
    लाइज़ोल: 'lizol', फिनॉयल: 'phenyl', नाइट: 'night', ऑल: 'all', आउट: 'out',
    अगरबत्ती: 'agarbatti', माचिस: 'machis', स्क्रब: 'scrub', गार्बेज: 'garbage',
    बैग: 'bag', रूम: 'room', फ्रेशनर: 'freshener', नूडल्स: 'noodles',
    बिस्कुट: 'biscuit', टॉफी: 'toffee',
  };

  // Lookup that also tolerates a missing nukta / anusvara / chandrabindu.
  const DEV2ROM_NORM = {};
  const devKey = w => w.replace(/[़ंँ]/g, '');
  for (const k of Object.keys(DEV2ROM)) DEV2ROM_NORM[devKey(k)] = DEV2ROM[k];

  function devToRoman(text) {
    return String(text)
      .replace(/[०-९]/g, d => DEV_DIGITS[d])
      .replace(/[ऀ-ॿ]+/g, w => DEV2ROM[w] || DEV2ROM_NORM[devKey(w)] || w);
  }

  function hasDevanagari(text) { return /[ऀ-ॿ]/.test(String(text)); }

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
    const raw = devToRoman(String(text)).toLowerCase();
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
    const t = devToRoman(String(text)).toLowerCase();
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

  /*
   * The outgoing rules check. This is a rules check on the reply the agent
   * is about to send — it is NOT a guard model and the page says so. Given a
   * result (and the catalogue + a stock lookup), it returns a list of
   * problems; an empty list means the reply may go out. Checks:
   *   1. every priced line names an item that exists in the catalogue, at
   *      the catalogue's price;
   *   2. every line amount is price × quantity, and the order total is the
   *      sum of the line amounts;
   *   3. no line promises more than the stock on the shelf (for a booked
   *      order the stock has already been taken, so its own quantity is
   *      added back before comparing);
   *   4. the reply text carries no broken value (NaN / undefined).
   */
  function checkOutgoing(result, items, stockOf) {
    const problems = [];
    if (!result) return ['no result to check'];
    if (typeof result.reply === 'string' && /₹\s*NaN|\bNaN\b|undefined/.test(result.reply)) {
      problems.push('reply text contains a broken value');
    }
    const order = result.order || result.heldOrder;
    if (order) {
      const byId = new Map(items.map(i => [i.id, i]));
      let sum = 0;
      for (const l of order.lines) {
        const cat = byId.get(l.itemId);
        if (!cat) { problems.push(`line "${l.name || l.itemId}" is not in the catalogue`); continue; }
        if (l.price !== cat.price) {
          problems.push(`${cat.name}: price ₹${l.price} does not match the catalogue price ₹${cat.price}`);
        }
        if (l.amount !== Math.round(l.price * l.qty)) {
          problems.push(`${cat.name}: line amount ₹${l.amount} is not ${l.qty} × ₹${l.price}`);
        }
        sum += l.amount;
        const onShelf = (stockOf(l.itemId) || 0) + (order.held ? 0 : l.qty);
        if (l.qty > onShelf) {
          problems.push(`${cat.name}: promised ${l.qty} ${l.unit} but only ${onShelf} ${l.unit} on the shelf`);
        }
      }
      if (order.total !== sum) {
        problems.push(`order total ₹${order.total} does not match the lines, which add up to ₹${sum}`);
      }
    }
    return problems;
  }

  function createAgent(items) {
    const docs = items.map(item => ({ item, ...buildVector(item) }));
    const stock = new Map(items.map(i => [i.id, i.stock]));
    const orders = [];
    const heldOrders = []; // orders above the approval threshold, stock untouched
    const guardLog = [];   // every problem the outgoing rules check has caught
    let guardChecked = 0;  // outgoing replies checked so far
    let pending = null; // {kind:'qty'|'confirm', itemId, qty?, score?}
    let orderSeq = 0;
    let lastLang = 'rom';

    function search(text, limit) {
      const normText = devToRoman(text);
      const qTokens = tokenize(normText).map(mapVariant)
        .filter(t => !STOPWORDS.has(t) && !/^\d+$/.test(t));
      const qVec = new Map();
      qTokens.forEach(t => qVec.set(t, (qVec.get(t) || 0) + 1));
      let qNorm = 0;
      qVec.forEach(w => { qNorm += w * w; });
      qNorm = Math.sqrt(qNorm) || 1;
      const lower = normText.toLowerCase();
      const scored = docs.map(d => {
        let dot = 0;
        qVec.forEach((w, t) => { if (d.vec.has(t)) dot += w * d.vec.get(t); });
        let score = dot / (qNorm * d.norm);
        // The confidence shown to the customer is the plain cosine
        // similarity, before the ranking bonuses below inflate it.
        const confidence = Math.max(0, Math.min(1, score));
        // Phrase bonus: the customer used a full alias or the item's name.
        for (const a of d.item.aliases || []) {
          if (a.length > 2 && lower.includes(a)) { score += 0.3; break; }
        }
        if (lower.includes(d.item.name.toLowerCase())) score += 0.3;
        return { item: d.item, score, confidence };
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

    // Build an order from matched lines. The outgoing rules check runs
    // BEFORE anything is committed: if it objects, nothing is booked, no
    // stock moves, and the caller falls back to a safe reply. An order
    // above the approval threshold is held — it lands in heldOrders with
    // its stock untouched until the owner approves it.
    function book(lines, when, originalText) {
      const orderLines = lines.map(l => ({
        itemId: l.item.id, name: l.item.name, hindi: l.item.hindi || '',
        qty: l.qty, unit: l.item.unit,
        price: l.item.price, amount: Math.round(l.item.price * l.qty),
        confidence: (l.score === undefined || l.score === null)
          ? null : Math.round(Math.max(0, Math.min(1, l.score)) * 100),
      }));
      const total = orderLines.reduce((s, l) => s + l.amount, 0);
      const held = total > APPROVAL_THRESHOLD;
      const draft = { lines: orderLines, total, held };
      const problems = checkOutgoing({ order: draft }, items, id => stock.get(id) || 0);
      if (problems.length) {
        guardLog.push({ at: new Date().toISOString(), stage: 'before-booking', problems });
        return null;
      }
      orderSeq += 1;
      const order = {
        id: orderSeq,
        lines: orderLines,
        total,
        when: when || 'today',
        at: new Date().toISOString(),
        from: originalText || '',
        held,
        status: held ? 'awaiting-approval' : 'booked',
      };
      if (held) {
        heldOrders.push(order);
      } else {
        lines.forEach(l => stock.set(l.item.id, (stock.get(l.item.id) || 0) - l.qty));
        orders.push(order);
      }
      pending = null;
      return order;
    }

    // The owner approves a held order: only now does stock move.
    function approveHeld(id) {
      const idx = heldOrders.findIndex(o => o.id === id);
      if (idx < 0) return { error: 'held order not found' };
      const held = heldOrders[idx];
      for (const l of held.lines) {
        if ((stock.get(l.itemId) || 0) < l.qty) {
          return { error: `${l.name} ka stock ab utna nahi bacha hai` };
        }
      }
      heldOrders.splice(idx, 1);
      held.held = false;
      held.status = 'booked';
      held.approvedAt = new Date().toISOString();
      held.lines.forEach(l => stock.set(l.itemId, (stock.get(l.itemId) || 0) - l.qty));
      orders.push(held);
      return { order: held };
    }

    // The owner rejects a held order: it is discarded, stock never moved.
    function rejectHeld(id) {
      const idx = heldOrders.findIndex(o => o.id === id);
      if (idx < 0) return null;
      const [held] = heldOrders.splice(idx, 1);
      held.status = 'rejected';
      return held;
    }

    function whenText(when, lang) {
      if (lang !== 'dev') return when;
      return {
        'tomorrow morning': 'कल सुबह', 'tomorrow': 'कल',
        'today evening': 'आज शाम', 'this evening': 'आज शाम', 'today': 'आज',
      }[when] || when;
    }

    function lineText(l, lang) {
      const name = (lang === 'dev' && l.hindi) ? l.hindi : l.name;
      return `${l.qty} ${l.unit} ${name} — ₹${l.amount}`;
    }

    function matchesOf(order, lang) {
      return order.lines
        .filter(l => l.confidence !== null && l.confidence !== undefined)
        .map(l => ({
          label: (lang === 'dev' && l.hindi) ? l.hindi : l.name,
          pct: l.confidence,
        }));
    }

    function bookReply(order, lang) {
      const lines = order.lines.map(l => lineText(l, lang)).join('; ');
      if (order.held) {
        return {
          type: 'approval', heldOrder: order, matches: matchesOf(order, lang),
          reply: lang === 'dev'
            ? `ऑर्डर #${order.id}: ${lines}। कुल ₹${order.total}। यह ₹${APPROVAL_THRESHOLD} से ऊपर का ऑर्डर है, ` +
              `इसलिए यह पहले दुकान के मालिक की मंज़ूरी का इंतज़ार करेगा। मालिक की सूची में यह "मंज़ूरी का इंतज़ार" ` +
              `में रखा है — मालिक Approve करेंगे, तभी स्टॉक बुक होगा।`
            : `Order #${order.id}: ${lines}. Total ₹${order.total}. Ye ₹${APPROVAL_THRESHOLD} se upar ka order hai, ` +
              `isliye ye pehle dukaan ke malik ki approval ka intezaar karega. Malik ki list me ye ` +
              `"waiting for approval" me rakha hai — malik Approve karenge, tabhi stock book hoga.`,
        };
      }
      return {
        type: 'booked', order, matches: matchesOf(order, lang),
        reply: lang === 'dev'
          ? `बुक हो गया जी! ऑर्डर #${order.id}: ${lines}। कुल ₹${order.total}। ` +
            `समय: ${whenText(order.when, lang)}। ऑर्डर दुकान की आज की सूची में लग गया है — सामान तैयार रहेगा।`
          : `Book ho gaya ji! Order #${order.id}: ${lines}. Total ₹${order.total}. ` +
            `Time: ${order.when}. Order dukaan ki aaj ki list me lag gaya hai — saaman ready rahega.`,
      };
    }

    function guardFailReply(lang) {
      return {
        type: 'guardfail',
        reply: lang === 'dev'
          ? 'माफ़ कीजिए, ऑर्डर लगाने में कुछ गड़बड़ हो गई — कृपया ऑर्डर फिर से भेजिए। कुछ भी बुक नहीं हुआ है।'
          : 'Maaf kijiye, order lagane me kuch gadbad ho gayi — kripya order dobara bhej dijiye. Kuch bhi book nahi hua hai.',
      };
    }

    // Every booking path ends here: book, or explain honestly why not.
    function finishBook(lines, when, originalText, lang) {
      const order = book(lines, when, originalText);
      if (!order) return guardFailReply(lang);
      return bookReply(order, lang);
    }

    function matchOf(hit, lang) {
      if (!hit) return [];
      return [{
        label: (lang === 'dev' && hit.item.hindi) ? hit.item.hindi : hit.item.name,
        pct: Math.round(Math.max(0, Math.min(1, hit.confidence !== undefined ? hit.confidence : hit.score)) * 100),
      }];
    }

    function handleInner(rawText) {
      const original = String(rawText || '');
      // The reply follows the customer's script: Devanagari in, Devanagari out.
      const lang = hasDevanagari(original) ? 'dev' : 'rom';
      lastLang = lang;
      const text = devToRoman(original).replace(/\r\n?/g, '\n').trim();
      const lower = text.toLowerCase();

      // 1) Follow-up to a question the agent just asked.
      if (pending && pending.kind === 'confirm' &&
          /^(haan|ha|yes|ok|theek|book|kar do|kardo|kar dijiye)\b/.test(lower)) {
        const item = items.find(i => i.id === pending.itemId);
        const qty = pending.qty || 1;
        if (item && (stock.get(item.id) || 0) >= qty) {
          return finishBook([{ item, qty, score: pending.score }], parseWhen(text), original, lang);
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
            if (left <= 0) return outOfStock(item, lang, null);
            if (qty > left) return insufficient(item, left, lang, null);
            return finishBook([{ item, qty, score: pending.score }], parseWhen(text), original, lang);
          }
        }
        pending = null; // fall through and treat as a fresh message
      }

      const wantsCheapest = /sasta|cheapest|sabse kam|kam daam/.test(lower);
      const isPriceQ = /kitn|price|rate|daam|dam\b|bhav|cost|mehnga|mehenga/.test(lower);
      const isBookIntent = /book|order|chahiye|dena|bhej|mangwa|lena hai|le lo|kar do|kardo/.test(lower) &&
        !/hai kya/.test(lower);
      const isStockQ = /hai kya|hai\?|available|milega|rakha hai|stock/.test(lower) || /\?$/.test(lower);

      // 2) Pasted list: one item per line, the way a WhatsApp list arrives.
      // Each line goes through the same search + quantity + stock path as a
      // typed sentence; lines that match nothing are named back to the
      // customer instead of being silently dropped or guessed.
      if (text.includes('\n')) {
        const rawLines = text.split('\n').map(s => s.trim()).filter(Boolean);
        if (rawLines.length > 1) {
          const byItem = new Map();
          const unmatched = [];
          const short = [];
          for (const line of rawLines) {
            const hits = search(line, 1);
            if (!hits.length || hits[0].score < 0.15) {
              // Pure filler lines ("book kar do", "kal ke liye") are not
              // reported as unmatched items.
              const meaningful = tokenize(line)
                .some(t => !STOPWORDS.has(t) && !/^\d+$/.test(t));
              if (meaningful) unmatched.push(line);
              continue;
            }
            const item = hits[0].item;
            const q = parseQuantity(line);
            const qty = q ? convertQty(q, item) : 1;
            if ((stock.get(item.id) || 0) < qty) { short.push({ item, left: stock.get(item.id) || 0 }); continue; }
            if (byItem.has(item.id)) {
              const ex = byItem.get(item.id);
              ex.qty = round2(ex.qty + qty);
            } else {
              byItem.set(item.id, { item, qty, score: hits[0].confidence });
            }
          }
          const lines = [...byItem.values()];
          if (lines.length) {
            const res = finishBook(lines, parseWhen(text), original, lang);
            if (res.type === 'booked' || res.type === 'approval') {
              if (unmatched.length) {
                res.reply += lang === 'dev'
                  ? ` कुछ लाइनें समझ नहीं आईं या दुकान में नहीं मिलीं: ${unmatched.map(u => '"' + u + '"').join(', ')} — इनके लिए बता दीजिए क्या करूँ?`
                  : ` Kuch lines samajh nahi aayi ya dukaan me nahi mili: ${unmatched.map(u => '"' + u + '"').join(', ')} — inke liye bata dijiye kya karun?`;
              }
              for (const s of short) {
                res.reply += lang === 'dev'
                  ? ` ${s.item.hindi || s.item.name} सिर्फ़ ${s.left} ${s.item.unit} बचा था, इसलिए सूची में नहीं लगाया।`
                  : ` ${s.item.name} sirf ${s.left} ${s.item.unit} bacha tha, isliye list me nahi lagaya.`;
              }
              res.listInfo = { unmatched, short: short.map(s => s.item.id) };
            }
            return res;
          }
          if (unmatched.length) {
            pending = null;
            return {
              type: 'refusal', listInfo: { unmatched, short: [] },
              reply: lang === 'dev'
                ? `माफ़ कीजिए, आपकी सूची की कोई भी लाइन दुकान के सामान से मेल नहीं खाई: ${unmatched.map(u => '"' + u + '"').join(', ')}। आटा, चावल, दाल, दूध, तेल, मसाले — इनमें से कुछ चाहिए तो बताइए।`
                : `Maaf kijiye, aapki list ki koi bhi line dukaan ke saaman se match nahi hui: ${unmatched.map(u => '"' + u + '"').join(', ')}. Atta, chawal, dal, doodh, tel, masale — inme se kuch chahiye to bataiye.`,
            };
          }
          // Nothing meaningful in the lines — fall through as a normal message.
        }
      }

      // 3) Multi-item order: "2 litre doodh aur 1 kg chini book kar do"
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
          lines.push({ item, qty, score: hits[0].confidence });
        }
        if (allFound && lines.length > 1) {
          return finishBook(lines, parseWhen(text), original, lang);
        }
      }

      // 4) Cheapest question.
      if (wantsCheapest) {
        const item = cheapest(text);
        if (!item) return refusal(lang);
        const topHit = search(text, 1);
        const hit = (topHit.length && topHit[0].item.id === item.id) ? topHit[0] : null;
        pending = { kind: 'qty', itemId: item.id, score: hit ? hit.confidence : null };
        return {
          type: 'cheapest', item, matches: matchOf(hit, lang),
          reply: lang === 'dev'
            ? `सबसे सस्ता विकल्प: ${item.name} (${item.hindi}) — ₹${item.price} प्रति ${item.unit}। ` +
              `स्टॉक में ${stock.get(item.id)} ${item.unit} है। बुक करना है तो मात्रा बता दीजिए।`
            : `Sabse sasta option: ${item.name} (${item.hindi}) — ₹${item.price} per ${item.unit}. ` +
              `Stock me ${stock.get(item.id)} ${item.unit} hai. Book karna hai to quantity bata dijiye.`,
        };
      }

      // 5) Find the item.
      const hits = search(text, 5);
      if (!hits.length || hits[0].score < 0.15) return refusal(lang);
      const item = hits[0].item;
      const left = stock.get(item.id) || 0;
      if (left <= 0) return outOfStock(item, lang, hits[0]);

      const q = parseQuantity(text);
      const qty = q ? convertQty(q, item) : null;

      // 6) Booking with a quantity — book it.
      if (isBookIntent && qty !== null) {
        if (qty > left) return insufficient(item, left, lang, hits[0]);
        return finishBook([{ item, qty, score: hits[0].confidence }], parseWhen(text), original, lang);
      }
      // 7) Booking without a quantity — ask how much.
      if (isBookIntent && qty === null) {
        pending = { kind: 'qty', itemId: item.id, score: hits[0].confidence };
        return {
          type: 'askqty', item, matches: matchOf(hits[0], lang),
          reply: lang === 'dev'
            ? `${item.name} — ₹${item.price} प्रति ${item.unit}। कितना बुक करूँ? ` +
              `(स्टॉक में ${left} ${item.unit} है)`
            : `${item.name} — ₹${item.price} per ${item.unit}. Kitna book karun? ` +
              `(stock me ${left} ${item.unit} hai)`,
        };
      }
      // 8) Price question.
      if (isPriceQ) {
        return {
          type: 'price', item, matches: matchOf(hits[0], lang),
          reply: lang === 'dev'
            ? `${item.name} (${item.hindi}) का दाम ₹${item.price} प्रति ${item.unit} है जी। ` +
              `स्टॉक में ${left} ${item.unit} है। बुक करना हो तो मात्रा बता दीजिए।`
            : `${item.name} (${item.hindi}) ka rate ₹${item.price} per ${item.unit} hai ji. ` +
              `Stock me ${left} ${item.unit} hai. Book karna ho to quantity bata dijiye.`,
        };
      }
      // 9) Stock / general question.
      let extra = '';
      if (qty !== null) {
        if (qty <= left) {
          extra = lang === 'dev'
            ? ` ${qty} ${item.unit} के लिए काफ़ी है। बुक कर दूँ?`
            : ` ${qty} ${item.unit} ke liye kaafi hai. Book kar dun?`;
          pending = { kind: 'confirm', itemId: item.id, qty, score: hits[0].confidence };
        } else {
          return insufficient(item, left, lang, hits[0]);
        }
      } else {
        extra = lang === 'dev' ? ' बुक करना हो तो मात्रा बता दीजिए।' : ' Book karna ho to quantity bata dijiye.';
        pending = { kind: 'qty', itemId: item.id, score: hits[0].confidence };
      }
      return {
        type: 'stock', item, matches: matchOf(hits[0], lang),
        reply: lang === 'dev'
          ? `है जी। ${item.name} (${item.hindi}) — ₹${item.price} प्रति ${item.unit}। ` +
            `स्टॉक में ${left} ${item.unit} है।${extra}`
          : `Hai ji. ${item.name} (${item.hindi}) — ₹${item.price} per ${item.unit}. ` +
            `Stock me ${left} ${item.unit} hai.${extra}`,
      };

      function outOfStock(it, lang, hit) {
        // Suggest the closest in-stock alternative in the same category:
        // most shared name words first (Brown Bread -> White Bread), then stock.
        const words = new Set(tokenize(it.name).filter(t => !/^\d+$/.test(t)));
        const shared = d => tokenize(d.item.name).filter(t => words.has(t)).length;
        const alt = docs
          .filter(d => d.item.category === it.category && d.item.id !== it.id && (stock.get(d.item.id) || 0) > 0)
          .sort((a, b) => (shared(b) - shared(a)) ||
            ((stock.get(b.item.id) || 0) - (stock.get(a.item.id) || 0)))[0];
        pending = alt ? { kind: 'qty', itemId: alt.item.id, score: null } : null;
        return {
          type: 'outofstock', item: it, matches: matchOf(hit, lang),
          reply: lang === 'dev'
            ? `माफ़ कीजिए, ${it.name} अभी ख़त्म है।` +
              (alt ? ` उसकी जगह ${alt.item.name} है — ₹${alt.item.price} प्रति ${alt.item.unit}। चाहिए तो मात्रा बता दीजिए।` : '')
            : `Maaf kijiye, ${it.name} abhi khatam hai.` +
              (alt ? ` Uski jagah ${alt.item.name} hai — ₹${alt.item.price} per ${alt.item.unit}. Chahiye to quantity bata dijiye.` : ''),
        };
      }
      function insufficient(it, lft, lang, hit) {
        pending = { kind: 'qty', itemId: it.id, score: hit ? hit.confidence : null };
        return {
          type: 'insufficient', item: it, matches: matchOf(hit, lang),
          reply: lang === 'dev'
            ? `माफ़ कीजिए, ${it.name} सिर्फ़ ${lft} ${it.unit} बचा है। उतना बुक कर दूँ, या कुछ और दूँ?`
            : `Maaf kijiye, ${it.name} sirf ${lft} ${it.unit} bacha hai. Utna book kar dun, ya kuch aur dun?`,
        };
      }
      function refusal(lang) {
        pending = null;
        return {
          type: 'refusal',
          reply: lang === 'dev'
            ? 'माफ़ कीजिए, यह सामान हमारी दुकान में नहीं मिलता — कोई मेल नहीं मिला, इसलिए अंदाज़ा नहीं लगाया। ' +
              'हमारे पास आटा, चावल, दाल, दूध, तेल, मसाले, नमकीन और रोज़ के घर का सामान मिलता है। कुछ और चाहिए?'
            : 'Maaf kijiye, ye item hamari dukaan me nahi milta — koi match nahi mila, isliye andaza nahi lagaya. ' +
              'Hamare paas atta, chawal, dal, doodh, tel, masale, namkeen aur roz ke ghar ka saaman milta hai. Kuch aur chahiye?',
        };
      }
    }

    // The outgoing rules check runs on every reply before it goes out.
    // book() already runs the same check before committing an order, so a
    // failure here means an inconsistency slipped through: log it, and never
    // send a booking promise that failed the check.
    function handle(rawText) {
      const result = handleInner(rawText);
      guardChecked += 1;
      const problems = checkOutgoing(result, items, id => stock.get(id) || 0);
      if (problems.length) {
        guardLog.push({ at: new Date().toISOString(), stage: 'outgoing', type: result.type, problems });
        result.guarded = problems;
        if (result.order || result.heldOrder) {
          result.reply = guardFailReply(lastLang).reply;
        }
      }
      return result;
    }

    return {
      handle, search, cheapest, orders, heldOrders,
      approveHeld, rejectHeld, guardLog,
      lastLang: () => lastLang,
      guardStats: () => ({ checked: guardChecked, caught: guardLog.length }),
      stockOf: id => stock.get(id) || 0,
      parseQuantity, convertQty, parseWhen,
    };
  }

  return { createAgent, parseQuantity, tokenize, checkOutgoing, devToRoman, hasDevanagari, APPROVAL_THRESHOLD };
});
