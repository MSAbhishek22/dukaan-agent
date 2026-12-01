/* Dukaan Agent — page wiring: chat, owner's order list, bench, product card. */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const chatLog = $('chatLog'), chatForm = $('chatForm'), chatInput = $('chatInput');
  const ORDERS_KEY = 'dukaan-agent-orders-v1';

  let catalogue = null;
  let agent = null;
  let selectedItem = null;

  // ---------- owner's order list (localStorage) ----------
  function loadOrders() {
    try { return JSON.parse(localStorage.getItem(ORDERS_KEY)) || []; }
    catch (e) { return []; }
  }
  function saveOrders(list) {
    try { localStorage.setItem(ORDERS_KEY, JSON.stringify(list)); } catch (e) { /* private mode */ }
  }
  function renderOrders() {
    const list = loadOrders();
    const ul = $('ordersList');
    ul.innerHTML = '';
    $('ordersEmpty').style.display = list.length ? 'none' : 'block';
    let total = 0;
    for (const o of list) {
      total += o.total;
      const li = document.createElement('li');
      const head = document.createElement('div');
      head.className = 'o-head';
      head.innerHTML = `<span>Order #${o.id}</span><span class="o-when">${o.when}</span>`;
      li.appendChild(head);
      for (const l of o.lines) {
        const d = document.createElement('div');
        d.textContent = `${l.qty} ${l.unit} × ${l.name} — ₹${l.amount}`;
        li.appendChild(d);
      }
      const t = document.createElement('div');
      t.innerHTML = `<strong>Total ₹${o.total}</strong>`;
      li.appendChild(t);
      ul.appendChild(li);
    }
    $('ordersTotal').textContent = '₹' + total;
  }
  $('ordersClear').addEventListener('click', () => { saveOrders([]); renderOrders(); });

  // ---------- owner's held orders (approval gate, live in the agent) ----------
  function renderHeld() {
    const wrap = $('heldWrap');
    if (!agent) { wrap.hidden = true; return; }
    const held = agent.heldOrders;
    wrap.hidden = held.length === 0;
    const ul = $('heldList');
    ul.innerHTML = '';
    for (const o of held) {
      const li = document.createElement('li');
      const head = document.createElement('div');
      head.className = 'o-head';
      head.innerHTML = `<span>Order #${o.id} — waiting for approval</span><span class="o-when">${o.when}</span>`;
      li.appendChild(head);
      for (const l of o.lines) {
        const d = document.createElement('div');
        d.textContent = `${l.qty} ${l.unit} × ${l.name} — ₹${l.amount}`;
        li.appendChild(d);
      }
      const t = document.createElement('div');
      t.innerHTML = `<strong>Total ₹${o.total}</strong> — above ₹500, so nothing is booked yet.`;
      li.appendChild(t);
      const row = document.createElement('div');
      row.className = 'held-actions';
      const ok = document.createElement('button');
      ok.className = 'held-approve'; ok.type = 'button'; ok.textContent = 'Approve — book it';
      ok.addEventListener('click', () => approveHeld(o.id));
      const no = document.createElement('button');
      no.className = 'held-reject'; no.type = 'button'; no.textContent = 'Reject';
      no.addEventListener('click', () => rejectHeld(o.id));
      row.appendChild(ok); row.appendChild(no);
      li.appendChild(row);
      ul.appendChild(li);
    }
  }

  function noteBooked(order) {
    const list = loadOrders();
    list.push(order);
    saveOrders(list);
    renderOrders();
    // Keep the 3D shelf honest: booked stock shrinks on the shelf too.
    if (window.DukaanScene) {
      for (const l of order.lines) {
        window.DukaanScene.setStock(l.itemId, agent.stockOf(l.itemId));
      }
    }
  }

  function approveHeld(id) {
    const out = agent.approveHeld(id);
    renderHeld();
    if (out.order) {
      noteBooked(out.order);
      addMsg(`Malik ne Order #${id} approve kar diya — ab ye book ho gaya hai, stock bhi ghat gaya.`, 'system');
    } else {
      addMsg(`Order #${id} approve nahi ho paya: ${out.error || 'kuch gadbad ho gayi'}.`, 'system');
    }
    renderGuard();
  }
  function rejectHeld(id) {
    agent.rejectHeld(id);
    renderHeld();
    addMsg(`Malik ne Order #${id} reject kar diya — kuch bhi book nahi hua, stock waisa ka waisa hai.`, 'system');
    renderGuard();
  }

  // ---------- outgoing rules check line ----------
  function renderGuard() {
    if (!agent) return;
    const s = agent.guardStats();
    $('guardLine').textContent =
      `Outgoing rules check: ${s.checked} repl${s.checked === 1 ? 'y' : 'ies'} checked before sending, ` +
      `${s.caught} held back. (A rules check on the text — catalogue, totals, stock — not a guard model.)`;
  }

  // ---------- chat ----------
  function addMsg(text, who) {
    const d = document.createElement('div');
    d.className = 'msg ' + who;
    d.textContent = text;
    chatLog.appendChild(d);
    chatLog.scrollTop = chatLog.scrollHeight;
    return d;
  }

  function addMatches(result) {
    if (!result.matches || !result.matches.length) return;
    // The agent knows which script the customer wrote in — roman replies
    // still quote the item's Hindi name, so the reply text is no guide.
    const dev = agent && agent.lastLang && agent.lastLang() === 'dev';
    const lines = result.matches.map(m => dev
      ? `मिलान: ${m.label} — ${m.pct}%`
      : `Matched: ${m.label} — ${m.pct}% sure`);
    addMsg(lines.join('\n'), 'match');
  }

  function send(text) {
    const msg = (text || '').trim();
    if (!msg || !agent) return;
    addMsg(msg, 'customer');
    const result = agent.handle(msg);
    setTimeout(() => {
      addMsg(result.reply, 'agent');
      addMatches(result);
      if (result.order) noteBooked(result.order);
      if (result.heldOrder) renderHeld();
      renderGuard();
    }, 220);
  }

  chatForm.addEventListener('submit', e => {
    e.preventDefault();
    send(chatInput.value);
    chatInput.value = '';
    chatInput.focus();
  });
  // The box is a textarea so a whole list can be pasted; Enter sends,
  // Shift+Enter makes a new line.
  chatInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      chatForm.requestSubmit();
    }
  });
  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => send(chip.getAttribute('data-q')));
  });

  // ---------- voice input (Web Speech API) ----------
  // The transcript is plain text and goes through send() — the same
  // matcher/booking path as typing. Where the browser has no speech
  // recognition, the button says so instead of pretending.
  const micBtn = $('micBtn');
  micBtn.addEventListener('click', () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      addMsg('Voice input is not supported in this browser — Chrome me mic kaam karega. Tab tak type kijiye, ya poori list paste kar dijiye.', 'system');
      return;
    }
    let rec;
    try { rec = new SR(); } catch (e) {
      addMsg('Voice input is not supported in this browser — Chrome me mic kaam karega.', 'system');
      return;
    }
    rec.lang = 'hi-IN';
    rec.interimResults = true;
    micBtn.classList.add('listening');
    micBtn.textContent = 'Sun raha hun…';
    let finalText = '';
    rec.onresult = ev => {
      let interim = '';
      for (const r of ev.results) {
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      chatInput.value = finalText + interim;
    };
    rec.onerror = ev => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        addMsg('Mic ki permission nahi mili — browser ke address bar se mic allow kijiye, phir dubara dabaiye.', 'system');
      } else if (ev.error !== 'aborted') {
        addMsg('Voice sun nahi paya (' + ev.error + ') — ek baar phir boliye, ya type kar dijiye.', 'system');
      }
    };
    rec.onend = () => {
      micBtn.classList.remove('listening');
      micBtn.textContent = 'Boliye';
      const said = (finalText || chatInput.value || '').trim();
      chatInput.value = '';
      if (said) send(said);
    };
    try { rec.start(); } catch (e) { /* already running */ }
  });

  // ---------- product card (filled from the 3D shelf) ----------
  function showProduct(item) {
    selectedItem = item;
    $('pcEmpty').hidden = true;
    $('pcBody').hidden = false;
    $('pcCat').textContent = item.category;
    $('pcName').textContent = item.name;
    $('pcHindi').textContent = item.hindi;
    $('pcPrice').textContent = `₹${item.price} per ${item.unit}`;
    const left = agent ? agent.stockOf(item.id) : item.stock;
    $('pcStock').textContent = left > 0 ? `${left} ${item.unit}` : 'Finished — out of stock';
  }
  $('pcAsk').addEventListener('click', () => {
    if (!selectedItem) return;
    document.getElementById('chatPanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
    send(`${selectedItem.name} hai kya?`);
  });
  window.__dukaanOnSelect = showProduct;

  // ---------- bench ----------
  $('benchRun').addEventListener('click', () => {
    if (!catalogue) return;
    const core = window.DukaanBench.runBench(window.DukaanAgent.createAgent, catalogue.items);
    const ext = window.DukaanBench.runExtended(window.DukaanAgent.createAgent, catalogue.items);
    const out = { results: core.results.concat(ext.results), passed: core.passed + ext.passed, total: core.total + ext.total };
    $('benchScore').textContent = `${out.passed} / ${out.total}`;
    const body = $('benchBody');
    body.innerHTML = '';
    for (const r of out.results) {
      const tr = document.createElement('tr');
      const says = r.turns.map(t => '"' + t + '"').join(' → ');
      tr.innerHTML = `<td>${r.id}</td><td></td><td></td>` +
        `<td class="${r.pass ? 'pass' : 'fail'}">${r.pass ? 'PASS' : 'FAIL — ' + r.problems.join('; ')}</td>`;
      tr.children[1].textContent = r.name;
      tr.children[2].textContent = says;
      body.appendChild(tr);
    }
  });

  // ---------- scroll reveal ----------
  const revealIO = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); revealIO.unobserve(en.target); } });
  }, { threshold: 0.08 });
  document.querySelectorAll('.reveal').forEach(el => revealIO.observe(el));

  // ---------- boot ----------
  fetch('catalogue.json')
    .then(r => r.json())
    .then(data => {
      catalogue = data;
      agent = window.DukaanAgent.createAgent(data.items);
      renderOrders();
      renderHeld();
      renderGuard();
      addMsg('Namaste ji! Sharma General Store se Dukaan Agent bol raha hun. ' +
        'Saaman ka rate, stock, ya order — jo chahiye, jaise aap WhatsApp pe likhte hain waise likhiye.', 'agent');
      addMsg('Tip: type kijiye ("1 kg chini chahiye"), "Boliye" daba ke boliye, ya poori list paste kar dijiye — ek line, ek saaman. Devanagari me bhi chalega: "२ किलो आटा बुक करो".', 'system');
      addMsg('Rule: ₹500 se upar ka order pehle malik ki approval ke liye rukta hai — neeche malik ki list me Approve/Reject milega.', 'system');
      const initScene = () => {
        if (window.DukaanScene) window.DukaanScene.init(data.items);
      };
      if (window.DukaanScene) initScene();
      else window.addEventListener('dukaan-scene-ready', initScene, { once: true });
    })
    .catch(() => addMsg('Catalogue file load nahi ho payi. Page ko local server se kholiye (python3 -m http.server).', 'system'));
})();
