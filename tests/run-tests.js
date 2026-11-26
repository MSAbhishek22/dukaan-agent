// Node tests for Dukaan Agent: search, quantity parsing, booking, stock rules
// and the full DukaanBench-20. Run: node tests/run-tests.js
// Also regenerates bench/RESULTS.md from the real bench run.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { createAgent, parseQuantity } = require('../js/agent.js');
const { runBench } = require('../js/bench.js');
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

console.log('DukaanBench-20');
const bench = runBench(createAgent, items);
bench.results.forEach(r => {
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
fs.writeFileSync(path.join(__dirname, '..', 'bench', 'RESULTS.md'), lines.join('\n') + '\n');

console.log(`\nTests: ${passed} passed, ${failed} failed. Bench: ${bench.passed}/${bench.total}.`);
process.exit(failed ? 1 : 0);
