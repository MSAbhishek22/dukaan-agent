// Node tests for Dukaan Agent: search, quantity parsing, booking, stock rules
// and the full DukaanBench-20. Run: node tests/run-tests.js
// Also regenerates bench/RESULTS.md from the real bench run.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { createAgent, parseQuantity, checkOutgoing, devToRoman, APPROVAL_THRESHOLD } = require('../js/agent.js');
const { runBench, runExtended } = require('../js/bench.js');
const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'catalogue.json'), 'utf8'));
const items = catalogue.items;

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { failed++; console.log('FAIL  ' + name + ' — ' + e.message); }
}
const fresh = () => createAgent(JSON.parse(JSON.stringify(items)));

console.log('Catalogue');
test('catalogue has 120+ items', () => assert.ok(items.length >= 120, items.length));
test('every item has name, hindi, price, unit, stock', () => {
  for (const i of items) {
    assert.ok(i.name && i.hindi && i.category, i.id);
    assert.ok(typeof i.price === 'number' && i.price > 0, i.id);
    assert.ok(typeof i.stock === 'number' && i.stock >= 0, i.id);
  }
});
test('item ids are unique', () => {
  assert.strictEqual(new Set(items.map(i => i.id)).size, items.length);
});

console.log('Quantity parsing');
test('"5 litre" -> 5 litre', () => assert.deepStrictEqual(parseQuantity('5 litre doodh'), { value: 5, unit: 'litre' }));
test('"500 ml" -> 500 ml', () => assert.deepStrictEqual(parseQuantity('500 ml tel'), { value: 500, unit: 'ml' }));
test('"2 kg" -> 2 kg', () => assert.deepStrictEqual(parseQuantity('2 kg atta'), { value: 2, unit: 'kg' }));
test('"ek kilo" -> 1 kilo', () => assert.deepStrictEqual(parseQuantity('ek kilo arhar dal'), { value: 1, unit: 'kilo' }));
test('"aadha litre" -> 0.5 litre', () => assert.deepStrictEqual(parseQuantity('aadha litre doodh'), { value: 0.5, unit: 'litre' }));
test('"do packet" -> 2 packet', () => assert.deepStrictEqual(parseQuantity('do packet maggi'), { value: 2, unit: 'packet' }));
test('long sentence with a stray number is not a quantity', () =>
  assert.strictEqual(parseQuantity('mera ghar 4 number gali me hai, atta hai kya'), null));

console.log('Search');
test('search "doodh" finds Amul Taaza first', () => {
  const hits = fresh().search('doodh hai kya');
  assert.strictEqual(hits[0].item.id, 'amul-taaza-milk-1-l');
});
test('search "khula doodh" finds loose milk first', () => {
  const hits = fresh().search('khula doodh');
  assert.strictEqual(hits[0].item.id, 'loose-milk-per-litre');
});
test('search "chawal" finds a rice first', () => {
  const hits = fresh().search('chawal');
  assert.ok(hits[0].item.category === 'Atta, Rice & Grains');
});
test('search "pizza" finds nothing', () => {
  const hits = fresh().search('pizza base');
  assert.ok(hits.length === 0 || hits[0].score < 0.15);
});

console.log('Conversation behaviour');
test('booking reduces stock', () => {
  const a = fresh();
  const before = a.stockOf('amul-taaza-milk-1-l');
  const r = a.handle('5 litre doodh book kar do');
  assert.strictEqual(r.type, 'booked');
  assert.strictEqual(a.stockOf('amul-taaza-milk-1-l'), before - 5);
});
test('booking more than stock is refused, stock unchanged', () => {
  const a = fresh();
  const r = a.handle('500 litre doodh book kar do');
  assert.strictEqual(r.type, 'insufficient');
  assert.strictEqual(a.orders.length, 0);
});
test('out-of-stock item is reported, with an alternative offered', () => {
  const r = fresh().handle('brown bread hai kya?');
  assert.strictEqual(r.type, 'outofstock');
  assert.ok(/White Bread/.test(r.reply), r.reply);
});
test('unknown item gets a polite refusal', () => {
  const r = fresh().handle('pizza base hai kya?');
  assert.strictEqual(r.type, 'refusal');
});
test('cheapest rice is Sona Masoori at Rs 62/kg', () => {
  const item = fresh().cheapest('sabse sasta chawal');
  assert.strictEqual(item.id, 'sona-masoori-rice-per-kg');
});
test('a new item named after a cheapest answer is not booked as the old item', () => {
  const a = fresh();
  a.handle('sabse sasta chawal kaun sa hai?'); // agent now waits for a rice quantity
  const r = a.handle('1 kg chini chahiye');
  assert.strictEqual(r.type, 'booked');
  assert.strictEqual(r.order.lines[0].itemId, 'sugar-loose-per-kg');
  assert.strictEqual(r.order.total, 45);
});
test('orders get sequential ids and totals', () => {
  const a = fresh();
  a.handle('1 kg chini book karo');
  const r2 = a.handle('2 kg atta book karo');
  assert.strictEqual(a.orders.length, 2);
  assert.strictEqual(r2.order.id, 2);
  assert.strictEqual(r2.order.total, 84);
});

console.log('Devanagari input');
test('devToRoman turns "२ किलो आटा बुक करो" into roman words + ASCII digits', () =>
  assert.strictEqual(devToRoman('२ किलो आटा बुक करो'), '2 kilo atta book karo'));
test('parseQuantity reads Devanagari digits + unit', () =>
  assert.deepStrictEqual(parseQuantity('२ किलो आटा'), { value: 2, unit: 'kilo' }));
test('search "आटा है क्या" finds loose atta first', () => {
  const hits = fresh().search('आटा है क्या');
  assert.strictEqual(hits[0].item.id, 'atta-loose-per-kg');
});
test('a Devanagari order books, and the reply is in Devanagari', () => {
  const r = fresh().handle('२ किलो आटा बुक करो');
  assert.strictEqual(r.type, 'booked');
  assert.strictEqual(r.order.total, 84);
  assert.ok(/[ऀ-ॿ]/.test(r.reply), r.reply);
});
test('a Devanagari "हाँ" confirms a pending order', () => {
  const a = fresh();
  a.handle('२ किलो आटा है क्या?'); // stock question; the agent asks "book kar dun?"
  const r = a.handle('हाँ');
  assert.strictEqual(r.type, 'booked');
  assert.strictEqual(r.order.total, 84);
});

console.log('Pasted list input');
test('a pasted 3-line list books as one 3-line order', () => {
  const r = fresh().handle('2 kg atta\n1 litre doodh\n1 kg chini');
  assert.strictEqual(r.type, 'booked');
  assert.strictEqual(r.order.lines.length, 3);
  assert.strictEqual(r.order.total, 195);
});
test('a list line the shop does not sell is named, the rest still books', () => {
  const r = fresh().handle('1 kg chini\n1 kg pizza base');
  assert.strictEqual(r.type, 'booked');
  assert.strictEqual(r.order.lines.length, 1);
  assert.deepStrictEqual(r.listInfo.unmatched, ['1 kg pizza base']);
  assert.ok(/pizza base/.test(r.reply), r.reply);
});
test('a list where nothing matches is a refusal, not a guess', () => {
  const r = fresh().handle('1 kg pizza base\n2 pc burger bun');
  assert.strictEqual(r.type, 'refusal');
});

console.log('Match confidence');
test('a stock answer carries the match confidence for the matched item', () => {
  const r = fresh().handle('tata namak hai kya?');
  assert.strictEqual(r.type, 'stock');
  assert.ok(Array.isArray(r.matches) && r.matches.length === 1, JSON.stringify(r.matches));
  assert.strictEqual(r.matches[0].label, 'Tata Salt 1 kg');
  assert.ok(r.matches[0].pct >= 1 && r.matches[0].pct <= 99, r.matches[0].pct);
});
test('booked order lines carry a confidence percentage', () => {
  const r = fresh().handle('1 kg chini chahiye');
  assert.strictEqual(r.type, 'booked');
  assert.ok(typeof r.order.lines[0].confidence === 'number');
});
test('a refusal carries no match — it says so instead of guessing', () => {
  const r = fresh().handle('pizza base hai kya?');
  assert.strictEqual(r.type, 'refusal');
  assert.ok(!r.matches || r.matches.length === 0);
});

console.log('Approval gate (orders above Rs 500)');
test('an order at the threshold books at once; above it, it is held', () => {
  const under = fresh().handle('1 bag aashirvaad atta book karo'); // Rs 445
  assert.strictEqual(under.type, 'booked');
  const a = fresh();
  const r = a.handle('2 bag aashirvaad atta book karo'); // Rs 890
  assert.strictEqual(r.type, 'approval');
  assert.strictEqual(r.heldOrder.total, 890);
  assert.strictEqual(a.orders.length, 0);
  assert.strictEqual(a.stockOf('aashirvaad-atta-10-kg'), 14); // stock untouched while held
});
test('owner approval books the held order and moves the stock', () => {
  const a = fresh();
  const r = a.handle('2 bag aashirvaad atta book karo');
  const out = a.approveHeld(r.heldOrder.id);
  assert.ok(out.order, JSON.stringify(out));
  assert.strictEqual(a.orders.length, 1);
  assert.strictEqual(a.stockOf('aashirvaad-atta-10-kg'), 12);
  assert.strictEqual(a.heldOrders.length, 0);
});
test('owner rejection discards the held order; stock never moves', () => {
  const a = fresh();
  const r = a.handle('2 bag aashirvaad atta book karo');
  const rej = a.rejectHeld(r.heldOrder.id);
  assert.strictEqual(rej.status, 'rejected');
  assert.strictEqual(a.orders.length, 0);
  assert.strictEqual(a.stockOf('aashirvaad-atta-10-kg'), 14);
});
test('the threshold is the stated Rs 500', () => assert.strictEqual(APPROVAL_THRESHOLD, 500));

console.log('Outgoing rules check');
test('a clean booked order passes the outgoing check', () => {
  const a = fresh();
  const r = a.handle('1 kg chini chahiye');
  assert.deepStrictEqual(checkOutgoing(r, items, id => a.stockOf(id)), []);
  assert.deepStrictEqual(a.guardLog, []);
});
test('the check catches a line that is not in the catalogue', () => {
  const bad = { type: 'booked', reply: 'ok', order: { held: false, total: 10, lines: [
    { itemId: 'no-such-item', name: 'Ghost', qty: 1, unit: 'pc', price: 10, amount: 10 } ] } };
  const problems = checkOutgoing(bad, items, () => 99);
  assert.ok(problems.some(p => /not in the catalogue/.test(p)), problems.join('; '));
});
test('the check catches a total that does not add up', () => {
  const bad = { type: 'booked', reply: 'ok', order: { held: false, total: 999, lines: [
    { itemId: 'sugar-loose-per-kg', name: 'Sugar', qty: 1, unit: 'kg', price: 45, amount: 45 } ] } };
  const problems = checkOutgoing(bad, items, () => 99);
  assert.ok(problems.some(p => /total/.test(p)), problems.join('; '));
});
test('the check catches a line amount that is not price x qty', () => {
  const bad = { type: 'booked', reply: 'ok', order: { held: false, total: 50, lines: [
    { itemId: 'sugar-loose-per-kg', name: 'Sugar', qty: 1, unit: 'kg', price: 45, amount: 50 } ] } };
  const problems = checkOutgoing(bad, items, () => 99);
  assert.ok(problems.some(p => /line amount/.test(p)), problems.join('; '));
});
test('the check catches a promise beyond the stock on the shelf', () => {
  const bad = { type: 'booked', reply: 'ok', order: { held: true, total: 45 * 500, lines: [
    { itemId: 'sugar-loose-per-kg', name: 'Sugar', qty: 500, unit: 'kg', price: 45, amount: 45 * 500 } ] } };
  const problems = checkOutgoing(bad, items, () => 120);
  assert.ok(problems.some(p => /only 120/.test(p)), problems.join('; '));
});
test('real conversations leave the guard log empty and count the checks', () => {
  const a = fresh();
  a.handle('2 kg atta hai kya?');
  a.handle('haan');
  a.handle('pizza base hai kya?');
  const s = a.guardStats();
  assert.strictEqual(s.checked, 3);
  assert.strictEqual(s.caught, 0);
});

console.log('DukaanBench-20');
const bench = runBench(createAgent, items);
bench.results.forEach(r => {
  test(`bench #${r.id} ${r.name}`, () => assert.deepStrictEqual(r.problems, []));
});

console.log('DukaanBench extended (new input paths)');
const ext = runExtended(createAgent, items);
ext.results.forEach(r => {
  test(`bench #${r.id} ${r.name}`, () => assert.deepStrictEqual(r.problems, []));
});

// Write bench/RESULTS.md from the actual run.
const lines = [];
lines.push('# DukaanBench-20 — results');
lines.push('');
lines.push('20 scripted customer conversations run against the Dukaan Agent code that ships on the page');
lines.push('(js/agent.js), each case on a fresh copy of catalogue.json. Generated by tests/run-tests.js —');
lines.push('these are the real outputs of the last run, not hand-written numbers.');
lines.push('');
lines.push(`**Score: ${bench.passed}/${bench.total}**`);
lines.push('');
lines.push('| # | Case | Customer says | Result |');
lines.push('|---|---|---|---|');
for (const r of bench.results) {
  lines.push(`| ${r.id} | ${r.name} | ${r.turns.map(t => '"' + t + '"').join(' → ')} | ${r.pass ? 'PASS' : 'FAIL — ' + r.problems.join('; ')} |`);
}
lines.push('');
lines.push('## Sample replies from the run');
lines.push('');
for (const r of bench.results.slice(0, 6)) {
  lines.push(`- **#${r.id} ${r.name}:** ${r.reply}`);
}
lines.push('');
lines.push('## Extended cases — the new input paths');
lines.push('');
lines.push('Five more scripted conversations for the paths the Infer-a-Thon brief asks for:');
lines.push('a voice-note transcript, pasted multi-line lists, a Devanagari order, and the');
lines.push('₹500 owner-approval hold. Same runner, same fresh-catalogue rule.');
lines.push('');
lines.push(`**Score: ${ext.passed}/${ext.total}**`);
lines.push('');
lines.push('| # | Case | Customer says | Result |');
lines.push('|---|---|---|---|');
for (const r of ext.results) {
  lines.push(`| ${r.id} | ${r.name} | ${r.turns.map(t => '"' + t.replace(/\n/g, ' ⏎ ') + '"').join(' → ')} | ${r.pass ? 'PASS' : 'FAIL — ' + r.problems.join('; ')} |`);
}
lines.push('');
for (const r of ext.results) {
  lines.push(`- **#${r.id} ${r.name}:** ${r.reply}`);
}
fs.writeFileSync(path.join(__dirname, '..', 'bench', 'RESULTS.md'), lines.join('\n') + '\n');

console.log(`\nTests: ${passed} passed, ${failed} failed. Bench: ${bench.passed}/${bench.total}. Extended bench: ${ext.passed}/${ext.total}.`);
process.exit(failed ? 1 : 0);
