/* Money plan: the math. No UI, no storage. Works in the browser (window.Model) and in node (require). */
(function (root) {
  'use strict';

  var PEOPLE = ['Winnie', 'Andrew'];
  var MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var CATS = [{ n: 'Investments', c: '#2563eb' }, { n: 'Savings', c: '#6d4fd6' }, { n: 'Expenses', c: '#d9560f' }];
  var SHADES = ['#2563eb', '#7da6f2', '#6d4fd6', '#a99bea', '#d9560f', '#ee9a6c', '#f4c4a8'];
  // IRA is the first bucket. Its max comes from the yearly limit the person sets (see metaFor).
  var META = [
    { n: 'IRA', cat: 0, max: 625 }, { n: 'Brokerage', cat: 0, max: 6000 },
    { n: 'Core savings', cat: 1, max: 4000 }, { n: 'Save for taxes', cat: 1, max: 3000 },
    { n: 'Special occasions', cat: 2, max: 2000 }, { n: 'Winnie spending', cat: 2, max: 1500 }, { n: 'Andrew spending', cat: 2, max: 1500 }
  ];
  var PRESETS = { bal: [0.20, 0.21, 0.16, 0.14, 0.10, 0.07, 0.07], buf: [0.20, 0.07, 0.32, 0.16, 0.10, 0.07, 0.07] };
  var RET_TARGET = 0.15;
  // Estimated taxes, used only until a paystub take-home is entered. Federal comes from will-i-owe's brackets (tax.js).
  // Social Security and Medicare are added on top. State is a flat rate the person enters.
  var Tax = typeof require === 'function' && typeof module !== 'undefined' ? require('./tax.js') : root.Tax;
  var TAX_YEAR = Tax && Tax.YEARS[new Date().getFullYear()] ? new Date().getFullYear() : 2026;
  var SS_RATE = 0.062, SS_WAGE_BASE = 184500, MEDICARE_RATE = 0.0145, MEDICARE_EXTRA = 0.009, MEDICARE_EXTRA_FROM = 200000;
  // Massachusetts: flat 5% on income after personal exemptions, with a 4% surtax over about $1.1 million. Pre-tax 401k is NOT deducted for Massachusetts (health costs are). Exemptions are the 2025 amounts; the 2026 married figure is unchanged on the draft form.
  var MA = { rate: 0.05, exSingle: 4400, exJoint: 8800, exDep: 1000, ficaCap: 2000, surtaxRate: 0.04, surtaxFrom: 1107750 };
  function blankTax() { return { status: 'split', kids: 0, stateName: 'MA', state: 0, v: 2 }; }

  // Yearly taxes for each person. wages = pay after pre-tax deductions; ficaWages = pay after only the deductions that also skip Social Security and Medicare (health costs, not 401k).
  function estimateTaxes(d) {
    var t = Object.assign(blankTax(), d.tax || {});
    var who = PEOPLE.map(function (k) {
      var p = d.pp[k], gross = (p.gross || 0) * (p.freq || 24);
      var mine = d.deds.filter(function (x) { return x.owner === k && x.tax === 'pre'; });
      var pre = sum(mine, function (x) { return x.amt; }) * 12;
      var ficaFree = sum(mine.filter(function (x) { return x.kind !== 'saving'; }), function (x) { return x.amt; }) * 12;
      return { gross: gross, wages: Math.max(0, gross - pre), fica: Math.max(0, gross - ficaFree), stateWages: Math.max(0, gross - ficaFree) };
    });
    var fed = [0, 0];
    if (Tax) {
      var yr = TAX_YEAR;
      if (t.status === 'mfj') {
        var tot = who[0].wages + who[1].wages;
        var joint = Tax.project({ year: yr, status: 'mfj', ytdWages: tot, curWages: 0, curFit: 0, ytdFit: 0, left: 0, freq: 'biweekly', kids: t.kids || 0 }).tax;
        fed = who.map(function (w) { return tot > 0 ? joint * w.wages / tot : joint / 2; });
      } else {
        // Each person is figured on their own pay. 'split' = Winnie on married-filing-jointly brackets, Andrew as single (how the two paychecks are withheld).
        var sts = t.status === 'split' ? ['mfj', 'single'] : ['single', 'single'];
        var kidsTo = t.status === 'split' ? 0 : (who[0].wages >= who[1].wages ? 0 : 1);
        fed = who.map(function (w, i) { return Tax.project({ year: yr, status: sts[i], ytdWages: w.wages, curWages: 0, curFit: 0, ytdFit: 0, left: 0, freq: 'biweekly', kids: i === kidsTo ? (t.kids || 0) : 0 }).tax; });
      }
    }
    var parts = who.map(function (w, i) {
      var social = SS_RATE * Math.min(w.fica, SS_WAGE_BASE);
      var medicare = MEDICARE_RATE * w.fica + MEDICARE_EXTRA * Math.max(0, w.fica - MEDICARE_EXTRA_FROM);
      return { federal: fed[i], social: social, medicare: medicare, state: 0 };
    });
    if (t.stateName === 'MA') {
      var fic = parts.map(function (p) { return Math.min(MA.ficaCap, p.social + p.medicare); });
      var big2 = t.status === 'split' ? 0 : (who[0].stateWages >= who[1].stateWages ? 0 : 1);
      var ma = function (wages, exemption, ficaDed) { var tx = Math.max(0, wages - exemption - ficaDed); return MA.rate * tx + MA.surtaxRate * Math.max(0, tx - MA.surtaxFrom); };
      if (t.status === 'mfj') {
        var tw = who[0].stateWages + who[1].stateWages;
        var jt = ma(tw, MA.exJoint + MA.exDep * (t.kids || 0), fic[0] + fic[1]);
        parts.forEach(function (p, i) { p.state = tw > 0 ? jt * who[i].stateWages / tw : jt / 2; });
      } else {
        parts.forEach(function (p, i) { p.state = ma(who[i].stateWages, (t.status === 'split' && i === 0 ? MA.exJoint : MA.exSingle) + (i === big2 ? MA.exDep * (t.kids || 0) : 0), fic[i]); });
      }
    } else {
      parts.forEach(function (p, i) { p.state = (t.state || 0) / 100 * who[i].wages; });
    }
    return parts.map(function (p) { p.total = p.federal + p.social + p.medicare + p.state; return p; });
  }

  function money(n) { var r = Math.round(n); return (r < 0 ? '-' : '') + '$' + Math.abs(r).toLocaleString('en-US'); }
  function pct(a, b) { return b > 0 ? Math.round(a / b * 100) + '%' : '0%'; }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function sum(arr, f) { return arr.reduce(function (s, x) { return s + (f ? f(x) : x); }, 0); }

  // Each person has their own IRA limit (2026: $7,500 under 50). Married couples can both contribute, even when only one earns.
  // So the household limit is the per-person limit times the number of people it covers. A number you type wins.
  var IRA_EACH = 7500;
  function iraPeople(d) {
    if (d.tax && d.tax.status !== 'single') return PEOPLE.length;
    return Math.max(1, PEOPLE.filter(function (k) { return calc(d).ppl[k].gross > 0; }).length);
  }
  function iraLimit(d) { return d.iraYearly == null ? IRA_EACH * iraPeople(d) : (d.iraYearly || 0); }

  function metaFor(d) {
    var m = META.map(function (x) { return { n: x.n, cat: x.cat, max: x.max }; });
    m[0].max = Math.max(0, Math.round(iraLimit(d) / 12));
    return m;
  }

  function blankBills() {
    return [
      ['b1', 'Home', 'Rent'], ['b2', 'Home', 'Utilities'],
      ['b6', 'Kids', 'Daycare'],
      ['b8', 'Subscriptions and phone', 'Phone'], ['b9', 'Subscriptions and phone', 'Streaming and music'], ['b10', 'Subscriptions and phone', 'Gym'],
      ['b11', 'Everyday', 'Household budget']
    ].map(function (a) { return { id: a[0], g: a[1], n: a[2], amt: 0, fixed: false, custom: false }; });
  }

  // Older saved copies split utilities into four lines, had an Activities line, and split the household budget in three.
  // Fold them into the current lines so nothing is lost: utilities and household budget keep the combined total.
  function migrateBills(bills) {
    var by = {};
    bills.forEach(function (b) { by[b.id] = b; });
    var old = ['b3', 'b4', 'b5', 'b7', 'b12', 'b13'];
    if (!old.some(function (id) { return by[id]; })) return bills;
    var amt = function (id) { return by[id] ? by[id].amt : 0; };
    var out = [];
    bills.forEach(function (b) {
      if (old.indexOf(b.id) >= 0) return;
      var n = clone(b);
      if (b.id === 'b2') { n.n = 'Utilities'; n.amt = amt('b2') + amt('b3') + amt('b4') + amt('b5'); n.fixed = false; }
      if (b.id === 'b11') { n.n = 'Household budget'; n.amt = amt('b11') + amt('b12') + amt('b13'); }
      out.push(n);
    });
    return out;
  }
  function blankDeds() {
    return [
      ['d1', 'Medical', 'Winnie', 'pre', 'cost'], ['d2', 'Dental', 'Winnie', 'pre', 'cost'], ['d3', 'Vision', 'Winnie', 'pre', 'cost'],
      ['d4', 'Health FSA', 'Andrew', 'pre', 'cost'], ['d5', 'Dependent care FSA', 'Winnie', 'pre', 'cost'],
      ['d6', '401k', 'Winnie', 'pre', 'saving'], ['d7', '401k', 'Andrew', 'pre', 'saving'],
      ['d8', 'ESPP', 'Winnie', 'post', 'saving'], ['d9', 'Life insurance', 'Andrew', 'post', 'cost']
    ].map(function (a) { return { id: a[0], n: a[1], owner: a[2], tax: a[3], kind: a[4], amt: 0, fixed: false, custom: false }; });
  }
  function blankPerson() { return { gross: 0, freq: 24, net: '', match: 0, eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }; }

  // Everything the person types. All zeros: the structure of the sheet with none of the numbers.
  function blankData() {
    return { bills: blankBills(), deds: blankDeds(), pp: { Winnie: blankPerson(), Andrew: blankPerson() },
      eqRate: 22, eqV: 2, plan: [0, 0, 0, 0, 0, 0, 0], iraYearly: null, fundSaved: 0, tax: blankTax(), dedBasis: { Winnie: 'month', Andrew: 'month' }, sample: false };
  }

  // Made-up numbers so a first visit shows how the app works.
  function sampleData() {
    var d = blankData();
    var bills = { b1: [3200, true], b2: [448, false], b6: [2900, true], b8: [110, true], b9: [40, false], b10: [65, false], b11: [1400, false] };
    d.bills.forEach(function (b) { b.amt = bills[b.id][0]; b.fixed = bills[b.id][1]; });
    var deds = { d1: [650, true], d2: [80, true], d3: [25, true], d4: [200, false], d5: [417, false], d6: [500, false], d7: [700, false], d8: [1100, false], d9: [60, true] };
    d.deds.forEach(function (x) { x.amt = deds[x.id][0]; x.fixed = deds[x.id][1]; });
    d.pp.Winnie.gross = 6250; d.pp.Winnie.match = 4000; d.pp.Winnie.eq = [0, 6000, 0, 0, 19700, 0, 0, 6000, 0, 0, 19700, 0];
    d.pp.Andrew.gross = 5000; d.pp.Andrew.match = 3000; d.pp.Andrew.eq = [0, 0, 5000, 0, 0, 0, 0, 5000, 0, 0, 0, 0];
    d.fundSaved = 31000;
    d.tax = { status: 'split', kids: 1, stateName: 'MA', state: 0, v: 2 };
    d.sample = true;
    d.plan = presetVals(calc(d).pool, 'bal', d);
    return d;
  }

  // Money in, bills, take-home per person. d needs bills, deds, pp, eqRate.
  function calc(d) {
    var bills = sum(d.bills, function (b) { return b.amt; });
    var ppl = {}, taxes = estimateTaxes(d);
    PEOPLE.forEach(function (k, ki) {
      var p = d.pp[k], freq = p.freq || 24, gross = p.gross * freq / 12;
      var mine = d.deds.filter(function (x) { return x.owner === k; });
      var pre = sum(mine.filter(function (x) { return x.tax === 'pre'; }), function (x) { return x.amt; });
      var post = sum(mine.filter(function (x) { return x.tax === 'post'; }), function (x) { return x.amt; });
      var parts = taxes[ki], estTax = parts.total / 12;
      var estTake = gross - pre - estTax - post;
      var net = Number(p.net) || 0;
      var actual = net > 0 ? net * freq / 12 : null;
      var take = actual === null ? estTake : actual;
      var eqYear = sum(p.eq);
      // ESPP comes out of paychecks after tax, so getting it back is not taxed again. Only the extra is.
      var espp = 12 * sum(mine.filter(function (x) { return x.tax === 'post' && (x.id === 'd8' || x.n === 'ESPP'); }), function (x) { return x.amt; });
      var eqTaxable = Math.max(0, eqYear - espp);
      var eqNet = eqYear - eqTaxable * d.eqRate / 100;
      ppl[k] = { gross: gross, pre: pre, post: post, tax: gross - pre - post - take, take: take, estTax: estTax, estParts: { federal: parts.federal / 12, social: parts.social / 12, medicare: parts.medicare / 12, state: parts.state / 12 }, estTake: estTake, actual: actual,
        ded: pre + post, match: p.match || 0, eq: p.eq.slice(), eqYear: eqYear, espp: espp, eqTaxable: eqTaxable, eqNet: eqNet };
    });
    var both = { gross: 0, pre: 0, post: 0, tax: 0, take: 0, ded: 0, match: 0, eqYear: 0, eqNet: 0, espp: 0, eqTaxable: 0, eq: new Array(12).fill(0) };
    PEOPLE.forEach(function (k) {
      ['gross', 'pre', 'post', 'tax', 'take', 'ded', 'match', 'eqYear', 'eqNet', 'espp', 'eqTaxable'].forEach(function (f) { both[f] += ppl[k][f]; });
      ppl[k].eq.forEach(function (v, i) { both.eq[i] += v; });
    });
    ppl.Both = both;
    var keep = 1 - d.eqRate / 100;
    var eqMonth = both.eqNet / 12;
    var reimb = sum(d.deds.filter(function (x) { return x.reimb || x.id === 'd5'; }), function (x) { return x.amt; });
    var moneyIn = both.take + eqMonth + reimb;
    return { reimb: reimb, bills: bills, ppl: ppl, keep: keep, eqMonth: eqMonth, moneyIn: moneyIn, pool: moneyIn - bills, dedTotal: both.ded };
  }

  function presetVals(pool, key, d) {
    var m = metaFor(d);
    return PRESETS[key].map(function (f, i) { return clamp(Math.round(f * pool / 50) * 50, 0, m[i].max); });
  }

  // What the plan adds up to: dollars per category, what has no job yet, and the three home checks.
  function summary(d) {
    var c = calc(d), m = metaFor(d), cat = [0, 0, 0];
    d.plan.forEach(function (v, i) { cat[m[i].cat] += v; });
    var used = sum(d.plan);
    var k401 = {};
    PEOPLE.forEach(function (o) { k401[o] = sum(d.deds.filter(function (x) { return x.n === '401k' && x.owner === o; }), function (x) { return x.amt; }); });
    var match = c.ppl.Both.match / 12, ira = d.plan[0];
    var retire = k401.Winnie + k401.Andrew + match + ira;
    // Gross pay = both paychecks plus equity spread over the year (ESPP money that comes back as equity is counted once).
    var Bp = c.ppl.Both, eqNew = Bp.eqYear / 12 - Math.min(Bp.espp, Bp.eqYear) / 12;
    var gross = Bp.gross + eqNew;
    var retParts = { k401: k401, match: match, ira: ira, total: retire, gross: gross, eqNew: eqNew, grossBy: { Winnie: c.ppl.Winnie.gross, Andrew: c.ppl.Andrew.gross } };
    var retPct = gross > 0 ? Math.round(retire / gross * 100) : 0;
    var bufGap = 6 * c.bills - d.fundSaved;
    var buffer = d.plan[2];
    return { calc: c, cat: cat, used: used, gap: Math.round(c.pool - used), retPct: retPct, retParts: retParts, bufGap: bufGap, buffer: buffer,
      monthsCovered: c.bills > 0 ? d.fundSaved / c.bills : 0,
      monthsToFull: bufGap <= 0 ? 0 : (buffer > 0 ? Math.ceil(bufGap / buffer) : null) };
  }

  // One column of the scenario comparison.
  function metrics(d) {
    var s = summary(d), c = s.calc;
    return { moneyIn: c.moneyIn, bills: c.bills, pool: c.pool, retAmt: s.retParts.total, retYr: s.retParts.total * 12, inv: d.plan[1], invYr: d.plan[1] * 12, sav: s.cat[1], exp: s.cat[2], gap: Math.max(0, s.gap), ret: s.retPct,
      months: s.bufGap <= 0 ? 'Fully funded' : (s.buffer > 0 ? s.monthsToFull + ' months' : 'Never at this pace') };
  }

  root.Model = { PEOPLE: PEOPLE, MONTHS: MONTHS, MONTH_NAMES: MONTH_NAMES, CATS: CATS, SHADES: SHADES, META: META, PRESETS: PRESETS, RET_TARGET: RET_TARGET,
    blankTax: blankTax, MA: MA, estimateTaxes: estimateTaxes, TAX_YEAR: TAX_YEAR, money: money, pct: pct, clamp: clamp, clone: clone, sum: sum, metaFor: metaFor, iraLimit: iraLimit, iraPeople: iraPeople, IRA_EACH: IRA_EACH,
    blankData: blankData, migrateBills: migrateBills, sampleData: sampleData, calc: calc, presetVals: presetVals, summary: summary, metrics: metrics };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Model;
})(typeof window !== 'undefined' ? window : globalThis);
