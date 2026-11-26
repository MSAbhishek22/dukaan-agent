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

  // ---------- chat ----------
  function addMsg(text, who) {
    const d = document.createElement('div');
    d.className = 'msg ' + who;
    d.textContent = text;
    chatLog.appendChild(d);
    chatLog.scrollTop = chatLog.scrollHeight;
    return d;
  }

  function send(text) {
    const msg = (text || '').trim();
    if (!msg || !agent) return;
    addMsg(msg, 'customer');
    const result = agent.handle(msg);
    setTimeout(() => {
      addMsg(result.reply, 'agent');
      if (result.order) {
        const list = loadOrders();
        list.push(result.order);
        saveOrders(list);
        renderOrders();
        // Keep the 3D shelf honest: booked stock shrinks on the shelf too.
        if (window.DukaanScene) {
          for (const l of result.order.lines) {
            window.DukaanScene.setStock(l.itemId, agent.stockOf(l.itemId));
          }
        }
      }
    }, 220);
  }

  chatForm.addEventListener('submit', e => {
    e.preventDefault();
    send(chatInput.value);
    chatInput.value = '';
    chatInput.focus();
  });
  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => send(chip.getAttribute('data-q')));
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
    const out = window.DukaanBench.runBench(window.DukaanAgent.createAgent, catalogue.items);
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
      addMsg('Namaste ji! Sharma General Store se Dukaan Agent bol raha hun. ' +
        'Saaman ka rate, stock, ya order — jo chahiye, jaise aap WhatsApp pe likhte hain waise likhiye.', 'agent');
      addMsg('Tip: neeche ke buttons dabaiye, ya khud type kijiye — "1 kg chini chahiye", "sarso tel ka rate?", "brown bread hai kya?"', 'system');
      const initScene = () => {
        if (window.DukaanScene) window.DukaanScene.init(data.items);
      };
      if (window.DukaanScene) initScene();
      else window.addEventListener('dukaan-scene-ready', initScene, { once: true });
    })
    .catch(() => addMsg('Catalogue file load nahi ho payi. Page ko local server se kholiye (python3 -m http.server).', 'system'));
})();
