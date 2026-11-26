/*
 * DukaanBench-20 — 20 scripted customer conversations with expected outcomes.
 * Runs against a FRESH agent for each case, so bookings in one case cannot
 * change the stock another case sees. Works in Node (tests, RESULTS.md) and
 * in the browser (the "Run DukaanBench-20" button on the page).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.DukaanBench = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // expect: type of the final reply; itemId of the main item; for bookings,
  // the order total and (for multi-item) the number of lines.
  const CASES = [
    { id: 1, name: 'Stock question with quantity', turns: ['2 kg atta hai kya?'],
      expect: { type: 'stock', itemId: 'atta-loose-per-kg' } },
    { id: 2, name: 'Book milk for tomorrow morning', turns: ['kal subah 5 litre doodh book kar do'],
      expect: { type: 'booked', itemId: 'amul-taaza-milk-1-l', qty: 5, total: 330, when: 'tomorrow morning' } },
    { id: 3, name: 'Cheapest rice', turns: ['sabse sasta chawal kaun sa hai?'],
      expect: { type: 'cheapest', itemId: 'sona-masoori-rice-per-kg' } },
    { id: 4, name: 'Book sugar with "chahiye"', turns: ['1 kg chini chahiye'],
      expect: { type: 'booked', itemId: 'sugar-loose-per-kg', qty: 1, total: 45 } },
    { id: 5, name: 'Mustard oil price in Hinglish', turns: ['sarso tel ka rate kya hai?'],
      expect: { type: 'price', itemId: 'mustard-oil-per-litre', price: 182 } },
    { id: 6, name: 'Haldi availability', turns: ['haldi hai kya?'],
      expect: { type: 'stock', itemId: 'haldi-powder-200-g' } },
    { id: 7, name: 'Out-of-stock item (brown bread)', turns: ['brown bread hai kya?'],
      expect: { type: 'outofstock', itemId: 'brown-bread-400-g' } },
    { id: 8, name: 'Item the shop does not sell (pizza base)', turns: ['pizza base hai kya?'],
      expect: { type: 'refusal' } },
    { id: 9, name: 'Book 2 single Maggi packets', turns: ['2 packet maggi book karo'],
      expect: { type: 'booked', itemId: 'maggi-single-70-g', qty: 2, total: 28 } },
    { id: 10, name: 'Hindi number word ("ek kilo")', turns: ['ek kilo arhar dal dena'],
      expect: { type: 'booked', itemId: 'arhar-dal-per-kg', qty: 1, total: 158 } },
    { id: 11, name: 'Milk price question', turns: ['doodh kitne ka hai?'],
      expect: { type: 'price', itemId: 'amul-taaza-milk-1-l', price: 66 } },
    { id: 12, name: 'Book 500 ml mustard oil (ml -> litre)', turns: ['500 ml sarso tel chahiye'],
      expect: { type: 'booked', itemId: 'mustard-oil-per-litre', qty: 0.5, total: 91 } },
    { id: 13, name: 'Cheapest cooking oil', turns: ['sabse sasta tel kaun sa hai?'],
      expect: { type: 'cheapest', itemId: 'soyabean-oil-per-litre' } },
    { id: 14, name: 'Brand + Hindi name (Tata namak)', turns: ['tata namak hai kya?'],
      expect: { type: 'stock', itemId: 'tata-salt-1-kg' } },
    { id: 15, name: 'Book a branded atta bag', turns: ['1 bag aashirvaad atta book karo'],
      expect: { type: 'booked', itemId: 'aashirvaad-atta-10-kg', qty: 1, total: 445 } },
    { id: 16, name: 'Out-of-stock masala', turns: ['biryani masala hai?'],
      expect: { type: 'outofstock', itemId: 'biryani-masala-100-g' } },
    { id: 17, name: 'Multi-item order in one message', turns: ['kal ke liye 2 litre doodh aur 1 kg chini book kar do'],
      expect: { type: 'booked', lines: 2, total: 177 } },
    { id: 18, name: 'Book detergent by brand', turns: ['1 packet surf excel book karo'],
      expect: { type: 'booked', itemId: 'surf-excel-1-kg', qty: 1, total: 118 } },
    { id: 19, name: 'Quantity asked, then answered', turns: ['doodh book kar do', '2 litre'],
      expect: { type: 'booked', itemId: 'amul-taaza-milk-1-l', qty: 2, total: 132 } },
    { id: 20, name: 'Stock answer, then "haan" confirms', turns: ['2 kg atta hai kya?', 'haan'],
      expect: { type: 'booked', itemId: 'atta-loose-per-kg', qty: 2, total: 84 } },
  ];

  function check(caseDef, result) {
    const e = caseDef.expect;
    const problems = [];
    if (!result) return ['no reply'];
    if (result.type !== e.type) problems.push(`type: got "${result.type}", want "${e.type}"`);
    if (e.itemId) {
      const got = result.item ? result.item.id : (result.order && result.order.lines[0] && result.order.lines[0].itemId);
      if (got !== e.itemId) problems.push(`item: got "${got}", want "${e.itemId}"`);
    }
    if (e.price !== undefined) {
      if (!result.item || result.item.price !== e.price) {
        problems.push(`price: got ${result.item && result.item.price}, want ${e.price}`);
      }
    }
    if (e.total !== undefined) {
      if (!result.order) problems.push('no order was booked');
      else if (result.order.total !== e.total) problems.push(`total: got ${result.order.total}, want ${e.total}`);
    }
    if (e.qty !== undefined && result.order) {
      const line = result.order.lines.find(l => l.itemId === e.itemId) || result.order.lines[0];
      if (!line || line.qty !== e.qty) problems.push(`qty: got ${line && line.qty}, want ${e.qty}`);
    }
    if (e.lines !== undefined && result.order && result.order.lines.length !== e.lines) {
      problems.push(`lines: got ${result.order.lines.length}, want ${e.lines}`);
    }
    if (e.when !== undefined && result.order && result.order.when !== e.when) {
      problems.push(`when: got "${result.order.when}", want "${e.when}"`);
    }
    return problems;
  }

  function runBench(createAgent, items) {
    const results = CASES.map(c => {
      const agent = createAgent(JSON.parse(JSON.stringify(items)));
      let last = null;
      for (const turn of c.turns) last = agent.handle(turn);
      const problems = check(c, last);
      return { id: c.id, name: c.name, turns: c.turns, pass: problems.length === 0, problems, reply: last && last.reply };
    });
    const passed = results.filter(r => r.pass).length;
    return { results, passed, total: CASES.length };
  }

  return { CASES, runBench };
});
