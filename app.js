/* Money plan: screens and events. State lives in D (your numbers) and U (what is on screen). */
(function () {
  'use strict';
  var M = window.Model, S = window.Store, root = document.getElementById('app');
  var money = M.money, pct = M.pct, clamp = M.clamp;

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { return Math.max(0, Number(String(v).replace(/[^0-9.]/g, '')) || 0); }

  // Fill in anything an older saved copy might lack.
  function normalize(d) {
    var b = M.blankData();
    d.bills = M.migrateBills(d.bills);
    
    if (d.fundSaved == null) d.fundSaved = 0;
    d.dedBasis = Object.assign({ Winnie: 'month', Andrew: 'month' }, d.dedBasis || {});
    if (d.eqRate == null) d.eqRate = 22;
    d.eqV = 2;
    var oldTax = d.tax;
    d.tax = Object.assign(M.blankTax(), oldTax || {});
    if (oldTax && !oldTax.v) { d.tax.status = 'split'; d.tax.v = 2; }
    M.PEOPLE.forEach(function (k) {
      var p = d.pp[k], z = b.pp[k];
      if (p.match == null) p.match = 0;
      if (!Array.isArray(p.eq) || p.eq.length !== 12) p.eq = z.eq.slice();
      if (!p.freq) p.freq = 24;
      if (p.net == null) p.net = '';
    });
    return d;
  }
  var D = normalize(S.loadData() || M.sampleData());
  var SC = S.loadScenarios();
  SC.forEach(function (x) { if (x.snap && x.snap.bills) x.snap.bills = M.migrateBills(x.snap.bills); });
  var U = { tab: 'home', who: 'Both', dedWho: 'Both', markFixed: false, label: '', msg: '', confirmDel: null, activeId: null, cmp: {}, editing: null };
  var nid = 0;

  function snapOf() { return M.clone({ bills: D.bills, deds: D.deds, pp: D.pp, eqRate: D.eqRate, tax: D.tax, dedBasis: D.dedBasis, plan: D.plan, iraYearly: D.iraYearly, fundSaved: D.fundSaved }); }
  function fullOf(snap) { var d = M.clone(snap); d.sample = false; return normalize(d); }
  function when(t) { return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }

  /* ---------- small pieces ---------- */
  // Text boxes (not type=number) so the cursor can be put back after each redraw. Zero shows as an empty box.
  function numIn(id, act, val, o) {
    o = o || {};
    var shown = (val === 0 || val === '0' || val == null) ? '' : val;
    return '<input id="' + id + '" class="' + (o.cls == null ? 'in2' : o.cls) + (o.fixed ? ' fixed' : '') + '" type="text" inputmode="decimal" autocomplete="off" value="' + esc(shown) + '" data-a="' + act + '"' + (o.k ? ' data-k="' + esc(o.k) + '"' : '') + (o.i != null ? ' data-i="' + o.i + '"' : '') + (o.label ? ' aria-label="' + esc(o.label) + '"' : '') + ' placeholder="' + esc(o.ph || '0') + '">';
  }
  function btn(a, text, o) {
    o = o || {};
    return '<button class="btn' + (o.sm ? ' sm' : '') + '" data-a="' + a + '"' + (o.k ? ' data-k="' + esc(o.k) + '"' : '') + (o.pressed != null ? ' aria-pressed="' + o.pressed + '"' : '') + (o.label ? ' aria-label="' + esc(o.label) + '"' : '') + '>' + text + '</button>';
  }
  function bar(segs) { return '<div class="bar">' + segs.map(function (s) { return '<div style="flex:' + Math.max(s.flex, 0) + ';background:' + s.color + '"></div>'; }).join('') + '</div>'; }

  /* ---------- screens ---------- */
  function whereGoes(s, c) {
    var B = c.ppl.Both, m = M.metaFor(D), sm = function (a) { return M.sum(a, function (x) { return x.amt; }); };
    var returned = Math.min(B.espp, B.eqYear) / 12;
    var eqNew = B.eqYear / 12 - returned, eqTax = (B.eqYear - B.eqNet) / 12;
    var G = B.gross + eqNew;
    if (!(G > 0)) return '';
    var isFsa = function (x) { return x.reimb || x.id === 'd5'; };
    var isEspp = function (x) { return x.id === 'd8' || x.n === 'ESPP'; };
    var live = D.deds.filter(function (x) { return x.amt > 0; });
    var benI = live.filter(function (x) { return x.kind !== 'saving' && !isFsa(x); }).map(function (x) { return { n: x.n, amt: x.amt }; });
    var k401 = live.filter(function (x) { return x.kind === 'saving' && x.n === '401k'; }).map(function (x) { return { n: x.owner + ' 401k', amt: x.amt }; });
    var otherSave = live.filter(function (x) { return x.kind === 'saving' && x.n !== '401k' && !isEspp(x); }).map(function (x) { return { n: x.n, amt: x.amt }; });
    var plan = function (idx) { return idx.map(function (i) { return { n: m[i].n, amt: D.plan[i] }; }).filter(function (x) { return x.amt > 0; }); };
    var retI = k401.concat(plan([0])), invI = plan([1]).concat(otherSave), setI = plan([2, 3, 4, 5, 6]);
    var taxI = [{ n: 'Taken from paychecks', amt: B.tax }, { n: 'Set aside on equity', amt: eqTax }].filter(function (x) { return x.amt > 0; });
    var billG = [['Home', 'Rent and utilities'], ['Kids', 'Kids and daycare'], ['Everyday', 'Everyday'], ['Subscriptions and phone', 'Subscriptions and phone']].map(function (g) {
      return { n: g[1], amt: M.sum(D.bills.filter(function (b) { return b.g === g[0]; }), function (b) { return b.amt; }) };
    }).filter(function (x) { return x.amt > 0; });
    var gap = Math.round(s.gap);
    var parts = [
      { k: 'tax', t: 'Taxes', amt: sm(taxI), col: '#f0997b', fg: '#993c1d', note: 'Paychecks and equity', items: taxI, head: 'Inside Taxes' },
      { k: 'bills', t: 'Bills', amt: c.bills, col: '#b9b2a6', fg: '#4a453e', note: 'Rent, kids, everyday', items: billG, head: 'Inside Bills', foot: c.reimb > 0 ? money(c.reimb) + ' of Kids and daycare is paid before tax through your dependent care FSA.' : '' },
      { k: 'ben', t: 'Health and benefits', amt: sm(benI), col: '#d6d0c6', fg: '#5e5e5e', note: 'Insurance, FSA', items: benI, head: 'Inside Health and benefits' },
      { k: 'ret', t: 'Retirement', amt: sm(retI), col: '#afa9ec', fg: '#534ab7', note: '401k and IRA', items: retI, head: 'Inside Retirement' },
      { k: 'inv', t: 'Investing', amt: sm(invI), col: '#5db37a', fg: '#1f6b37', note: 'Brokerage and other saving', items: invI, head: 'Inside Investing' },
      { k: 'set', t: 'Set aside', amt: sm(setI), col: '#7f9fe0', fg: '#1c3a73', note: 'Buffers, planned costs, spending money', items: setI, head: 'Inside Set aside' },
      { k: 'open', t: gap < 0 ? 'Over by' : 'Unallocated', amt: Math.abs(gap), col: gap < 0 ? '#e08b8b' : '#e3ddd2', fg: gap < 0 ? '#a32d2d' : '#6b655c', note: gap < 0 ? 'More planned than you have' : 'No job yet', items: [], head: '' }
    ];
    var pc = function (v) { return Math.round(v / G * 100); };
    var raw = parts.map(function (p) { return Math.max(p.amt, 0) / G * 100; }), fl = raw.map(Math.floor), left = Math.max(0, Math.round(raw.reduce(function (x, y) { return x + y; }, 0)) - fl.reduce(function (x, y) { return x + y; }, 0));
    raw.map(function (r, i) { return [r - fl[i], i]; }).sort(function (x, y) { return y[0] - x[0]; }).slice(0, left).forEach(function (o) { fl[o[1]] += 1; });
    parts.forEach(function (p, i) { p.pct = fl[i]; });
    var shown = parts.filter(function (p) { return p.amt > 0; });
    var sel = parts.filter(function (p) { return p.k === U.htile; })[0];
    var gr = function (l, v, tot) { return '<div style="display:flex;justify-content:space-between;padding:3px 0;font-size:14px;' + (tot ? 'border-top:1px solid #e3ddd2;margin-top:4px;padding-top:6px;font-weight:600' : 'color:var(--muted)') + '"><span>' + l + '</span><span>' + money(v) + '</span></div>'; };
    var h = '<div class="card"><div class="lbl">Where each month\'s ' + money(G) + ' of gross pay goes</div><div style="margin:6px 0 10px">' + gr('Paychecks, both of you', B.gross) + gr('Equity, spread evenly' + (returned > 0 ? ' (after ' + money(returned) + ' of ESPP that comes back)' : ''), eqNew) + gr('Gross pay', G, true) + '</div>' + bar(shown.map(function (p) { return { flex: p.amt, color: p.col }; })) +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px">' + shown.map(function (p) {
        return '<button type="button" class="tile tilebtn" style="min-width:0;display:flex;flex-direction:column;justify-content:flex-start' + (U.htile === p.k ? ';outline:2px solid #2563eb' : '') + '" data-a="htile" data-k="' + p.k + '" aria-expanded="' + (U.htile === p.k) + '"><span style="display:block;font-size:13px;font-weight:600;color:' + p.fg + '">' + p.t + '</span><span style="display:block;font-size:26px;font-weight:600">' + p.pct + '%</span><span class="lbl" style="display:block">' + money(p.amt) + '. ' + esc(p.note) + '</span></button>';
      }).join('') + '</div>';
    if (sel && sel.items.length) {
      var mx = Math.max.apply(null, sel.items.map(function (x) { return x.amt; }));
      h += '<div style="margin-top:12px;padding:12px 16px;background:#faf8f4;border:1px solid #e3ddd2;border-radius:10px;font-size:14px"><div style="font-weight:600;margin-bottom:6px">' + sel.head + ': where the ' + sel.pct + '% goes</div>' +
        sel.items.map(function (x) { return '<div style="display:flex;align-items:center;gap:10px;padding:4px 0"><span style="width:170px;flex:none">' + esc(x.n) + '</span><div style="flex:1"><div style="height:6px;border-radius:3px;background:' + sel.col + ';width:' + Math.max(2, Math.round(x.amt / mx * 100)) + '%"></div></div><span style="width:110px;flex:none;text-align:right">' + pc(x.amt) + '% \u00b7 ' + money(x.amt) + '</span></div>'; }).join('') +
        (sel.foot ? '<div class="lbl" style="margin-top:6px">' + esc(sel.foot) + '</div>' : '') + '</div>';
    }
    return h + '<div class="lbl" style="margin-top:10px">Gross is paychecks plus equity. ESPP money that comes back as equity and FSA reimbursements are counted once.</div></div>';
  }

  function home() {
    var s = M.summary(D), c = s.calc;
    if (c.ppl.Both.gross === 0) {
      return '<div class="card" style="padding:24px 26px"><h1 class="say">Start with what you earn, then what you owe.</h1><div class="lbl" style="font-size:15px">Add your pay and your bills and this page will tell you what is left to put to work each month.</div><div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">' + btn('goto', 'Add your paychecks', { k: 'income' }) + btn('goto', 'Add your bills', { k: 'budget' }) + '</div></div>';
    }
    var head = c.pool >= 0 ? 'After bills, you have ' + money(c.pool) + ' a month to put to work.' : 'Your bills are ' + money(-c.pool) + ' a month more than you bring in.';
    var sub = 'You bring in ' + money(c.moneyIn) + ' (paychecks plus equity spread evenly' + (c.reimb > 0 ? ', plus ' + money(c.reimb) + ' of FSA reimbursements' : '') + ') and ' + money(c.bills) + ' is spoken for by bills.';
    var retOk = s.retPct >= M.RET_TARGET * 100;
    var checks = [
      { t: 'Retirement', ok: retOk, head: retOk ? 'On track' : 'A little under', sub: s.retPct + '% of pay saved, including employer match. Target 15%.', more: retHow(s) },
      s.bufGap <= 0 ? { t: 'Emergency fund', ok: true, head: 'Fully funded', sub: 'Six months of bills are set aside.' }
        : { t: 'Emergency fund', ok: false, head: s.monthsCovered.toFixed(1) + ' of 6 months', sub: s.buffer > 0 ? 'Full in about ' + s.monthsToFull + ' months at ' + money(s.buffer) + ' a month of core savings.' : 'Add to Core savings in Plan to fill it.' },
      D.plan[3] > 0 ? { t: 'Taxes', ok: true, head: 'Covered', sub: money(D.plan[3]) + ' a month set aside.' } : { t: 'Taxes', ok: false, head: 'Nothing set aside', sub: 'Add some in Plan so April holds no surprise.' },
      D.plan[1] > 0 ? { t: 'Investing', ok: true, head: money(D.plan[1]) + ' a month', sub: 'Brokerage only. Your IRA counts toward Retirement.' } : { t: 'Investing', ok: false, head: 'Nothing yet', sub: 'Add Brokerage in Plan. Your IRA counts toward Retirement.' },
      D.plan[2] > 0 || D.fundSaved > 0 ? { t: 'Savings', ok: true, head: money(D.plan[2]) + ' a month', sub: 'Core savings. ' + money(D.fundSaved) + ' saved so far.' } : { t: 'Savings', ok: false, head: 'Nothing yet', sub: 'Add Core savings in Plan.' }
    ];
    var tsv = savTotal(s);
    if (tsv) checks.push(tsv);
    var segs = M.CATS.map(function (k, i) { return { flex: s.cat[i], color: k.c }; });
    if (s.gap > 0) segs.push({ flex: s.gap, color: '#d6d0c6' });
    var note = s.gap === 0 ? ['Every dollar has a job', 'good'] : s.gap > 0 ? [money(s.gap) + ' has no job yet', ''] : [money(-s.gap) + ' more than you have', 'warn'];
    return '<div class="card" style="padding:24px 26px"><div class="lbl">Each month</div><h1 class="say">' + esc(head) + '</h1><div style="font-size:15px;color:var(--muted)">' + esc(sub) + '</div></div>' +
      '<div class="grid3" style="margin-bottom:12px">' + checks.map(function (k) {
        return '<div class="card" style="margin:0"><div style="font-size:13px;font-weight:600" class="' + (k.ok ? 'good' : 'warn') + '">' + k.t + '</div><div style="font-size:17px;font-weight:600;margin-top:4px">' + esc(k.head) + '</div><div class="lbl">' + esc(k.sub) + '</div>' + (k.more || '') + '</div>';
      }).join('') + '</div>' +
      whereGoes(s, c) +
      '<div class="card"><div style="font-size:15px;font-weight:600;margin-bottom:10px">Your plan for the ' + money(c.pool) + '</div>' + bar(segs) +
      '<div class="lbl" style="display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:10px">' + M.CATS.map(function (k, i) { return '<span><span class="sw" style="background:' + k.c + '"></span>' + k.n + ' ' + money(s.cat[i]) + ' (' + pct(s.cat[i], c.pool) + ')</span>'; }).join('') + '</div>' +
      '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-top:12px"><div style="font-size:14px;font-weight:600" class="' + note[1] + '">' + esc(note[0]) + '</div>' + btn('goto', 'Adjust the plan', { k: 'plan' }) + '</div></div>';
  }

  // Retirement + Investing (Brokerage) + Savings (Core savings), each as a share of monthly gross pay (both paychecks plus equity).
  function savTotal(s) {
    var g = s.retParts.gross;
    if (!(g > 0)) return null;
    var parts = [['Retirement (401k, match, IRA)', s.retParts.total], ['Investing (Brokerage)', D.plan[1]], ['Savings (Core savings)', D.plan[2]]];
    var tot = parts.reduce(function (a, x) { return a + x[1]; }, 0);
    var p1 = function (v) { return (v / g * 100).toFixed(1); };
    var more = '<details style="margin-top:8px;font-size:13px"><summary style="cursor:pointer;font-weight:600">How we got this</summary><div style="margin-top:6px;display:grid;gap:3px">' +
      parts.map(function (x) { return '<div style="display:flex;justify-content:space-between;gap:8px"><span>' + esc(x[0]) + '</span><span>' + money(x[1]) + ' <span style="color:var(--muted)">(' + p1(x[1]) + '%)</span></span></div>'; }).join('') +
      '<div style="display:flex;justify-content:space-between;border-top:1px solid #e3ddd2;padding-top:3px;font-weight:600"><span>Total saved</span><span>' + money(tot) + '</span></div>' +
      '<div class="lbl">Each line is a monthly amount, shown as a share of ' + money(g) + ' of gross pay (both paychecks plus equity).</div></div></details>';
    return { t: 'Total savings', ok: true, head: Math.round(tot / g * 100) + '% of pay', sub: money(tot) + ' a month across retirement, investing and savings.', more: more };
  }

  function retHow(s) {
    var r = s.retParts, g = r.gross;
    function row(l, v) { return '<div style="display:flex;justify-content:space-between;gap:8px"><span>' + esc(l) + '</span><span>' + money(v) + ' <span style="color:var(--muted)">(' + (g ? (v / g * 100).toFixed(1) : '0') + '%)</span></span></div>'; }
    return '<details style="margin-top:8px;font-size:13px"><summary style="cursor:pointer;font-weight:600">How we got this</summary><div style="margin-top:6px;display:grid;gap:3px">' +
      row('Winnie 401k from paycheck', r.k401.Winnie) + row('Andrew 401k from paycheck', r.k401.Andrew) + row('Employer match (yearly total \u00f7 12)', r.match) + row('IRA from your Plan', r.ira) +
      '<div style="display:flex;justify-content:space-between;border-top:1px solid #e3ddd2;padding-top:3px;font-weight:600"><span>Saved for retirement</span><span>' + money(r.total) + '</span></div>' +
      '<div style="display:flex;justify-content:space-between"><span>Gross pay (paychecks + equity)</span><span>' + money(g) + '</span></div>' +
      '<div class="lbl">Each line is a monthly amount. ' + money(r.total) + ' \u00f7 ' + money(g) + ' = ' + s.retPct + '%. Equity is spread evenly across the year and counted as pay, and the 401k you type must be named \u201c401k\u201d to count.</div></div></details>';
  }

  function savParts(s) {
    var m = M.metaFor(D);
    var postItems = D.deds.filter(function (x) { return x.tax === 'post' && x.kind === 'saving' && x.amt > 0; });
    var preItems = D.deds.filter(function (x) { return x.tax === 'pre' && x.kind === 'saving' && x.amt > 0; });
    var planItems = D.plan.map(function (v, i) { return { n: m[i].n, cat: m[i].cat, amt: v }; }).filter(function (x) { return x.cat < 2 && x.amt > 0; });
    var invItems = planItems.filter(function (x) { return x.cat === 0; }), setItems = planItems.filter(function (x) { return x.cat === 1; });
    var post = M.sum(postItems, function (x) { return x.amt; }), plan = M.sum(planItems, function (x) { return x.amt; });
    var match = s.calc.ppl.Both.match / 12;
    return { invItems: invItems, setItems: setItems, inv: M.sum(invItems, function (x) { return x.amt; }), set: M.sum(setItems, function (x) { return x.amt; }), postItems: postItems, preItems: preItems, planItems: planItems, post: post, plan: plan, match: match, pre: M.sum(preItems, function (x) { return x.amt; }) + match, total: plan };
  }
  function tileBtn(key, label, big, small, cls, act, on) {
    act = act || 'tile'; var open = on == null ? U.tile === key : on;
    return '<button type="button" class="tile tilebtn" data-a="' + act + '" data-k="' + key + '" aria-expanded="' + open + '"' + (open ? ' style="outline:2px solid #2563eb"' : '') + '><span class="lbl" style="display:block">' + label + '</span><span style="display:block;font-weight:' + (cls ? 700 : 600) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + big + '</span>' + (small ? '<span class="lbl" style="display:block">' + esc(small) + '</span>' : '') + '</button>';
  }
  function drow(l, v, o) {
    o = o || {};
    return '<div style="display:flex;justify-content:space-between;gap:12px;padding:5px 0;' + (o.total ? 'border-top:1px solid #cfc8bd;margin-top:4px;font-weight:600;' : '') + (o.sub ? 'color:var(--muted);font-size:13px;' : '') + '"><span>' + esc(l) + '</span><span>' + v + '</span></div>';
  }
  function dhead(t) { return '<div style="font-weight:600;font-size:14px;margin:12px 0 2px">' + esc(t) + '</div>'; }
  function tileDetail(c, s) {
    var k = U.tile, h = '', hb = '', hs = '';
    if (!k) return '';
    if (k === 'in') {
      M.PEOPLE.forEach(function (o) { h += drow(o + ' take-home from paychecks', money(c.ppl[o].take)); });
      var q = c.ppl.Both;
      if (q.eqYear > 0) {
        h += drow('Equity, spread evenly', money(c.eqMonth));
        h += drow('From ' + money(q.eqYear / 12) + ' a month of equity, after ' + money((q.eqYear - q.eqNet) / 12) + ' set aside for tax', '', { sub: true });
      }
      if (c.reimb > 0) h += drow('Dependent care FSA paid back to you', money(c.reimb));
      h += drow('Money in each month', money(c.moneyIn), { total: true });
    }
    if (k === 'bills' || k === 'spoken') {
      ['Home', 'Kids', 'Subscriptions and phone', 'Everyday'].forEach(function (g) {
        var items = D.bills.filter(function (b) { return b.g === g && b.amt > 0; });
        if (!items.length) return;
        hb += dhead(g) + items.map(function (b) { return drow(b.n || 'New line', money(b.amt) + (b.fixed ? ' <span style="color:var(--muted)">fixed</span>' : '')); }).join('') + drow('Total ' + g, money(M.sum(items, function (b) { return b.amt; })), { total: true });
      });
      hb += drow('All bills each month', money(c.bills), { total: true });
    }
    if (k === 'sav' || k === 'spoken') {
      var v = savParts(s);
      hs += dhead('Counted in the total');
      v.planItems.forEach(function (x) { hs += drow(x.n + ', from your Plan', money(x.amt)); });
      if (!v.planItems.length) hs += drow('Nothing yet. Add some in Plan.', '');
      hs += drow('Saved and invested each month', money(v.total), { total: true });
      if (v.pre > 0) {
        hs += dhead('Also saved before tax (not in the total)');
        v.preItems.forEach(function (x) { hs += drow(x.n + ' (' + x.owner + ')', money(x.amt)); });
        if (v.match > 0) hs += drow('Employer 401k match', money(v.match));
        hs += drow('Retirement saved before tax', money(v.pre), { total: true });
        hs += drow('These come out of your paycheck before the money in figure, so adding them again would count them twice.', '', { sub: true });
      }
    }
    if (k === 'bills') h = hb;
    if (k === 'sav') h = hs;
    if (k === 'left') {
      var sp = savParts(s), m = M.metaFor(D);
      var pick = function (idx) { return idx.map(function (i) { return { n: m[i].n, amt: D.plan[i] }; }).filter(function (x) { return x.amt > 0; }); };
      var setI = pick([2, 3, 4, 5, 6]), invI = pick([0, 1]), gap = Math.round(s.gap);
      var tot = function (arr) { return M.sum(arr, function (x) { return x.amt; }); };
      var lines = function (items) { return items.length ? items.map(function (x) { return drow(x.n, money(x.amt)); }).join('') : drow('Nothing planned yet', ''); };
      var pre = '';
      if (sp.pre > 0) {
        pre = dhead('Also saved before tax (not in the total)') + sp.preItems.map(function (x) { return drow(x.n + ' (' + x.owner + ')', money(x.amt)); }).join('') + (sp.match > 0 ? drow('Employer 401k match', money(sp.match)) : '') + drow('Retirement saved before tax', money(sp.pre), { total: true }) + drow('These come out of your paycheck before the money in figure, so adding them again would count them twice.', '', { sub: true });
      }
      var panel = function (bg, bd, fg, title, sub, total, body) { return '<div style="background:' + bg + ';border:1px solid ' + bd + ';border-radius:10px;padding:12px 14px"><div style="font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:' + fg + '">' + title + '</div><div style="font-size:24px;font-weight:700;color:' + fg + '">' + total + '</div><div class="lbl" style="margin-bottom:4px;color:' + fg + '">' + sub + '</div>' + body + '</div>'; };
      h = '<div class="lbl" style="margin-bottom:8px">Where the ' + money(c.pool) + ' goes, from your Plan</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">' +
        panel('#e8eefb', '#c9d6f2', '#1c3a73', 'Set aside', 'Buffers, planned costs and spending money', money(tot(setI)), lines(setI)) +
        panel('#e6f5ea', '#bfe3c8', '#1f6b37', 'Investing', 'Money working for you', money(tot(invI)), lines(invI) + pre) +
        panel('#fff', '#cfc8bd', gap < 0 ? '#a32d2d' : '#4a453e', gap < 0 ? 'Over by' : 'Unallocated', gap < 0 ? 'More planned than you have' : 'No job yet', money(Math.abs(gap)), '') + '</div>' +
        '<div style="margin-top:14px">' + drow('Set aside + investing + unallocated', money(c.pool), { total: true }) + '</div>';
    }
    return '<div style="margin-top:12px;padding:12px 16px;background:#faf8f4;border:1px solid #e3ddd2;border-radius:10px;font-size:14px">' + h + '</div>';
  }

  function budget() {
    var s = M.summary(D), c = s.calc, mark = U.markFixed;
    var billsCtrl = M.sum(D.bills.filter(function (b) { return !b.fixed; }), function (b) { return b.amt; });
    var dedsCtrl = M.sum(D.deds.filter(function (d) { return !d.fixed; }), function (d) { return d.amt; });
    var top = '<div class="card" style="padding:14px 18px"><div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">' +
      '<div style="display:flex;flex-wrap:wrap;align-items:stretch;gap:8px;flex:1;min-width:300px">' +
      tileBtn('in', 'Money in', money(c.moneyIn), c.reimb > 0 ? 'includes ' + money(c.reimb) + ' FSA reimbursed' : '') + '<span class="op" aria-hidden="true">\u2212</span>' +
      tileBtn('bills', 'Bills', money(c.bills), money(billsCtrl) + ' in your control') + '<span class="op" aria-hidden="true">=</span>' +
      tileBtn('left', 'Left to put to work', money(c.pool), 'click to see where it goes', c.pool >= 0 ? 'good' : 'warn') + '</div>' +
      btn('mark', mark ? 'Done' : 'Mark as fixed', { pressed: mark }) + '</div>' + tileDetail(c, s) +
      '<div class="lbl" style="margin-top:8px">' + (mark ? 'Tick what you cannot change. Those go grey so you can focus on what is still yours to decide.' : 'Grey numbers are marked fixed. Use Mark as fixed to change which ones.') + '</div></div>';

    var billHtml = '<h2>Bills</h2>';
    ['Home', 'Kids', 'Subscriptions and phone', 'Everyday'].forEach(function (g) {
      var items = D.bills.filter(function (b) { return b.g === g; });
      billHtml += '<div class="bgroup"><div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0 4px;font-weight:600;font-size:14px"><span>' + esc(g) + '</span><span>' + money(M.sum(items, function (b) { return b.amt; })) + '</span></div>';
      items.forEach(function (b) {
        var box = mark ? '<input type="checkbox" data-a="billfixed" data-k="' + b.id + '" aria-label="Mark ' + esc(b.n || 'this line') + ' as fixed" style="width:20px;height:20px"' + (b.fixed ? ' checked' : '') + '>' : '';
        if (b.custom) {
          var editB = !b.n || U.editing === b.id;
          billHtml += '<div class="row2">' + box + (editB
            ? '<input id="billname-' + b.id + '" type="text" class="nameline" data-a="billname" data-k="' + b.id + '" placeholder="Name this line" aria-label="Name of this bill" value="' + esc(b.n) + '" style="flex:1">'
            : '<span style="flex:1" class="' + (b.fixed ? 'fixedtxt' : '') + '"><button class="namebtn" data-a="editname" data-k="' + b.id + '" title="Click to rename">' + esc(b.n) + '</button></span>') +
            numIn('bill-' + b.id, 'bill', b.amt, { k: b.id, fixed: b.fixed, label: 'Amount per month' }) + '</div>';
        } else {
          billHtml += '<div class="row2">' + box + '<label for="bill-' + b.id + '" style="flex:1" class="' + (b.fixed ? 'fixedtxt' : '') + '">' + esc(b.n) + '</label>' + numIn('bill-' + b.id, 'bill', b.amt, { k: b.id, fixed: b.fixed }) + '</div>';
        }
      });
      billHtml += '<button class="addlink" data-a="addbill" data-k="' + esc(g) + '" aria-label="Add a line to ' + esc(g) + '">+ Add a line</button></div>';
    });

    var dw = U.dedWho;
    var dedHtml = '<h2>Taken from your paycheck</h2><div class="lbl">These come out before take-home lands, so they change take-home. They are not subtracted again after bills.</div><div class="lbl" style="margin-top:4px">Type amounts the way you read them: per month, or per paycheck as on a paystub. Choose below for each of you. Totals are always shown per month.</div>' +
      '<div role="group" aria-label="Whose deductions" style="display:flex;gap:6px;margin:10px 0 0">' + ['Winnie', 'Andrew', 'Both'].map(function (n) { return btn('dedwho', n, { k: n, sm: true, pressed: dw === n }); }).join('') + '</div>' +
      ['Winnie', 'Andrew'].filter(function (n) { return dw === 'Both' || dw === n; }).map(function (n) { return '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px;font-size:13px"><span class="lbl">' + n + ' types amounts</span>' + btn('dedbasis', 'per month', { k: n + '|month', sm: true, pressed: !onCheck(n) }) + btn('dedbasis', 'per paycheck', { k: n + '|check', sm: true, pressed: onCheck(n) }) + '</div>'; }).join('') + '';
    [['pre', 'Pre-tax deductions'], ['post', 'After-tax deductions']].forEach(function (g) {
      var items = D.deds.filter(function (d) { return d.tax === g[0] && (dw === 'Both' || d.owner === dw); });
      dedHtml += '<div class="bgroup"><div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0 4px;font-weight:600;font-size:14px"><span>' + g[1] + '</span><span>' + money(M.sum(items, function (d) { return d.amt; })) + ' a month</span></div>';
      items.forEach(function (d) {
        var box = mark ? '<input type="checkbox" data-a="dedfixed" data-k="' + d.id + '" aria-label="Mark ' + esc(d.n || 'this line') + ' as fixed" style="width:20px;height:20px"' + (d.fixed ? ' checked' : '') + '>' : '';
        if (d.custom) {
          var editD = !d.n || U.editing === d.id;
          var ownTag = dw === 'Both' ? '<button class="tag tagbtn ' + d.owner.toLowerCase() + '" data-a="dedowner" data-k="' + d.id + '" aria-label="Whose paycheck: ' + d.owner + '. Click to switch" title="Click to switch">' + esc(d.owner) + '</button>' : '';
          dedHtml += '<div class="row2">' + box + (editD
            ? '<input id="dedname-' + d.id + '" type="text" class="nameline" data-a="dedname" data-k="' + d.id + '" placeholder="Name this line" aria-label="Name of this deduction" value="' + esc(d.n) + '" style="flex:1">' + ownTag
            : '<span style="flex:1" class="' + (d.fixed ? 'fixedtxt' : '') + '"><button class="namebtn" data-a="editname" data-k="' + d.id + '" title="Click to rename">' + esc(d.n) + '</button>' + (ownTag ? ' ' + ownTag : '') + perCheckNote(d) + '</span>') +
            numIn('ded-' + d.id, 'ded', dedShown(d), { k: d.id, fixed: d.fixed, label: onCheck(d.owner) ? 'Amount per paycheck' : 'Amount per month' }) + '</div>';
        } else {
          var note = d.kind === 'saving' ? 'saving' : '';
          var tag = dw === 'Both' ? ' <span class="tag ' + d.owner.toLowerCase() + '">' + esc(d.owner) + '</span>' : '';
          dedHtml += '<div class="row2">' + box + '<label for="ded-' + d.id + '" style="flex:1" class="' + (d.fixed ? 'fixedtxt' : '') + '">' + esc(d.n) + tag + (note ? ' <span class="lbl">' + note + '</span>' : '') + perCheckNote(d) + '</label>' + numIn('ded-' + d.id, 'ded', dedShown(d), { k: d.id, fixed: d.fixed }) + '</div>';
        }
      });
      dedHtml += '<button class="addlink" data-a="addded" data-k="' + g[0] + '" aria-label="Add a line to ' + g[1].toLowerCase() + '">+ Add a line</button></div>';
    });
    var shown = D.deds.filter(function (d) { return dw === 'Both' || d.owner === dw; });
    var costs = M.sum(shown.filter(function (d) { return d.kind !== 'saving'; }), function (d) { return d.amt; });
    var sav = M.sum(shown.filter(function (d) { return d.kind === 'saving'; }), function (d) { return d.amt; });
    dedHtml += '<div style="font-size:13px;padding-top:10px">' + (dw === 'Both' ? 'Of what comes out of your paychecks' : 'Of what comes out of ' + dw + '\'s paychecks') + ', ' + money(costs) + ' is cost and ' + money(sav) + ' is saving.</div>' +
      '<div class="lbl" style="padding-top:2px">Pre-tax comes out before income tax, so $100 costs you less than $100 of take-home.</div>';
    return top + '<div class="cols2"><div class="card" style="padding:8px 18px 12px;margin:0">' + billHtml + '</div><div class="card" style="padding:8px 18px 12px;margin:0">' + dedHtml + '</div></div>';
  }

  // One column of the paycheck math. Every line is rounded first and take-home is worked out from the rounded lines, so the column always adds up on screen.
  function payCol(r, m) {
    var g = Math.round(r.gross * m), pre = Math.round(r.pre * m), post = Math.round(r.post * m);
    var fed = Math.round(r.estParts.federal * m), soc = Math.round(r.estParts.social * m), med = Math.round(r.estParts.medicare * m), st = Math.round(r.estParts.state * m);
    var tax = fed + soc + med + st;
    return { g: g, pre: pre, post: post, fed: fed, soc: soc, med: med, st: st, tax: tax, take: g - pre - post - tax };
  }
  // Deduction amounts are stored per month. A person can type them as they appear on a paystub (per paycheck) instead.
  function freqOf(owner) { return (D.pp[owner] && D.pp[owner].freq) || 24; }
  function onCheck(owner) { return D.dedBasis[owner] === 'check'; }
  function dedShown(d) { return onCheck(d.owner) ? Math.round(d.amt * 12 / freqOf(d.owner) * 100) / 100 : d.amt; }
  // What a monthly Budget amount is on one paycheck of the owner's schedule, so it can be matched to a paystub.
  function perCheckNote(d) {
    var fr = freqOf(d.owner);
    if (!d.amt || fr === 12) return '';
    return ' <span class="lbl">' + (onCheck(d.owner) ? money(d.amt) + ' a month' : money(d.amt * 12 / fr) + ' a paycheck') + '</span>';
  }
  function filingFor(k) {
    var st = D.tax.status;
    return st === 'mfj' ? 'married, filing jointly with ' + (k === 'Winnie' ? 'Andrew' : 'Winnie') : st === 'split' ? (k === 'Winnie' ? 'married filing jointly' : 'single') : 'single';
  }
  function paycheckTable(r, f, freq) {
    var c = payCol(r, f), m = payCol(r, 1);
    var every = { 52: 'every week', 26: 'every two weeks', 24: 'twice a month', 12: 'monthly' }[freq] || 'per paycheck';
    function row(label, a, b, o) {
      o = o || {};
      return '<div style="display:grid;grid-template-columns:1fr 84px 84px;gap:6px;align-items:baseline;padding:2px 0' + (o.top ? ';border-top:1px solid #e0dad0;margin-top:4px;padding-top:6px;font-weight:700' : '') + (o.sub ? ';font-size:12px;color:var(--muted)' : '') + '"><span>' + label + '</span><span style="text-align:right">' + a + '</span><span style="text-align:right">' + b + '</span></div>';
    }
    function neg(n) { return n ? '- ' + money(n) : money(0); }
    return '<div style="margin-top:12px;padding-top:8px;border-top:1px solid #e0dad0;font-size:14px">' +
      '<div style="display:grid;grid-template-columns:1fr 84px 84px;gap:6px;font-size:12px;font-weight:600;padding-bottom:4px"><span class="lbl">Paid ' + every + '</span><span style="text-align:right">Each paycheck</span><span style="text-align:right">Per month</span></div>' +
      row('Gross pay', money(c.g), money(m.g)) +
      row('Pre-tax deductions <span class="lbl">from Budget</span>', neg(c.pre), neg(m.pre)) +
      row('After-tax deductions <span class="lbl">from Budget</span>', neg(c.post), neg(m.post)) +
      row('Taxes <span class="lbl">estimate</span>', neg(c.tax), neg(m.tax)) +
      row('Federal', neg(c.fed), neg(m.fed), { sub: true }) +
      row('Social Security', neg(c.soc), neg(m.soc), { sub: true }) +
      row('Medicare', neg(c.med), neg(m.med), { sub: true }) +
      (m.st || c.st ? row('State', neg(c.st), neg(m.st), { sub: true }) : '') +
      row('Estimated take-home', money(c.take), money(m.take), { top: true }) + '</div>';
  }
  function income() {
    var c = M.calc(D), who = U.who, p = c.ppl[who];
    var people = who === 'Both' ? M.PEOPLE : [who];
    var eqNet = p.eqNet, maxEq = Math.max.apply(null, p.eq.concat([1]));
    var h = '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">' + ['Winnie', 'Andrew', 'Both'].map(function (n) { return btn('who', n, { k: n, pressed: who === n }); }).join('') + '</div>';

    h += '<div class="card"><div style="font-size:15px;font-weight:600">Set up your paycheck</div><div class="lbl" style="margin-bottom:10px">Enter your gross pay. Deductions come from the Budget page. Add what your paystub actually paid out to see how close our estimate is.</div><div class="cols2">';
    people.forEach(function (k) {
      var pp = D.pp[k], r = c.ppl[k], f = 12 / pp.freq, est = payCol(r, f).take, act = Number(pp.net) || 0, diff = est - act;
      var mt = 'Add your paystub take-home to compare.', mc = 'background:#eeebe6;color:#4a453e';
      if (act > 0) {
        if (Math.abs(diff) <= 50) { mt = 'Close match: our estimate is within ' + money(Math.abs(diff)) + ' of your paystub.'; mc = 'background:#e3f4e8;color:#1f6b37'; }
        else { mt = 'Our estimate is ' + money(Math.abs(diff)) + (diff > 0 ? ' higher' : ' lower') + ' than your paystub. The plan uses your paystub number.'; mc = 'background:#fdf0d8;color:#7a4700'; }
      }
      h += '<div class="tile" style="padding:14px"><div style="font-weight:600;margin-bottom:8px">' + k + ' <span class="pill" style="font-weight:400;background:#fff">Taxed as ' + filingFor(k) + '</span></div>' +
        '<div style="display:grid;grid-template-columns:1fr 130px;gap:8px 10px;align-items:center;font-size:14px">' +
        '<label for="gross-' + k + '">Gross pay per paycheck</label>' + numIn('gross-' + k, 'gross', pp.gross, { cls: 'in', k: k, step: 50 }) +
        '<label for="freq-' + k + '">Paid</label><select id="freq-' + k + '" class="in" data-a="freq" data-k="' + k + '">' + [['52', 'Every week'], ['26', 'Every two weeks'], ['24', 'Twice a month'], ['12', 'Monthly']].map(function (o) { return '<option value="' + o[0] + '"' + (String(pp.freq) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
        '<label for="match-' + k + '">Employer 401k match per year</label>' + numIn('match-' + k, 'match', pp.match, { cls: 'in', k: k, step: 100 }) + '</div>' +
        paycheckTable(r, f, pp.freq) +
        '<div style="display:grid;grid-template-columns:1fr 130px;gap:8px 10px;align-items:center;font-size:14px;margin-top:12px"><label for="net-' + k + '">Actual take-home on your paystub</label>' + numIn('net-' + k, 'net', pp.net, { cls: 'in', k: k, ph: 'Amount' }) + '</div>' +
        '<div aria-live="polite" style="margin-top:10px;font-size:13px;font-weight:600;padding:8px 10px;border-radius:9px;' + mc + '">' + esc(mt) + '</div>' +
        '<div style="margin-top:8px;font-size:14px"><strong>' + money(r.take) + '</strong> a month goes into your plan' + (act > 0 ? ', from your paystub number. Changes in Budget and the tax set-up move the estimate above, but not this, until you clear the paystub box.' : ', from the estimate above.') + '</div></div>';
    });
    h += '</div><div class="lbl" style="margin-top:10px">Taxes are an estimate: federal income tax from the ' + M.TAX_YEAR + ' brackets, plus Social Security and Medicare, plus state tax. It will not match your paystub exactly, because paystubs follow your W-4. Once you enter your paystub, the plan uses your actual take-home instead.</div>' + btn('goto', 'Edit deductions in Budget', { k: 'budget' }).replace('class="btn"', 'class="btn" style="margin-top:10px"') + '</div>';

    h += '<div class="card"><div style="font-size:15px;font-weight:600">Your tax set-up</div><div class="lbl" style="margin-bottom:10px">Used for the estimate until you add paystub numbers. With Winnie married and Andrew single, each paycheck is figured on that person\'s own pay, and the child credit and exemptions go to Winnie.</div>' +
      '<div style="font-size:13px;padding:8px 10px;border-radius:9px;background:#fdf0d8;color:#7a4700;margin-bottom:10px"><strong>Assumption:</strong> ' + (D.tax.status === 'split' ? 'Winnie\'s pay is taxed as married filing jointly and Andrew\'s as single, each on their own pay. That is how your two paychecks are set up to be withheld, so it is not one joint return.' : D.tax.status === 'mfj' ? 'Your pay is combined and taxed as one joint return.' : 'Each of you is taxed as single, on your own pay.') + ' Change it below.</div>' +
      '<div style="display:grid;grid-template-columns:1fr 190px;gap:8px 10px;align-items:center;font-size:14px;max-width:560px">' +
      '<label for="taxstatus">How your paychecks are figured</label><select id="taxstatus" class="in" style="width:190px" data-a="taxstatus"><option value="split"' + (D.tax.status === 'split' ? ' selected' : '') + '>Winnie married, Andrew single</option><option value="mfj"' + (D.tax.status === 'mfj' ? ' selected' : '') + '>Together, married filing jointly</option><option value="single"' + (D.tax.status === 'single' ? ' selected' : '') + '>Each single</option></select>' +
      '<label for="taxkids">Kids under 17</label>' + numIn('taxkids', 'taxkids', D.tax.kids, { cls: 'in' }) +
      '<label for="taxstatename">State</label><select id="taxstatename" class="in" style="width:190px" data-a="taxstatename"><option value="MA"' + (D.tax.stateName === 'MA' ? ' selected' : '') + '>Massachusetts</option><option value="other"' + (D.tax.stateName !== 'MA' ? ' selected' : '') + '>Another state</option></select>' +
      (D.tax.stateName === 'MA' ? '' : '<label for="taxstate">State income tax rate, %</label>' + numIn('taxstate', 'taxstate', D.tax.state, { cls: 'in', ph: 'e.g. 5' })) + '</div>' +
      '<div class="lbl" style="margin-top:8px">Massachusetts is worked out for you: 5% after personal exemptions, with the 4% surtax over about $1.1 million. For another state, enter a flat rate (0 if it has no income tax).</div></div>';

    h += '<div class="grid3" style="margin-bottom:12px">' +
      '<div class="card" style="margin:0"><div class="lbl">Paychecks, take-home</div><div class="num">' + money(p.take) + '</div><div class="lbl">per month</div></div>' +
      '<div class="card" style="margin:0"><div class="lbl">Equity you can plan with</div><div class="num">' + money(eqNet / 12) + '</div><div class="lbl">per month, spread evenly</div></div>' +
      '<div class="card" style="margin:0"><div class="lbl">Employer 401k match</div><div class="num">' + money(p.match) + '</div><div class="lbl">per year, goes to retirement</div></div></div>';

    h += '<div class="card"><div style="font-size:15px;font-weight:600;margin-bottom:10px">How a paycheck gets to take-home, per month</div>' +
      bar([{ flex: p.take, color: '#2563eb' }, { flex: p.ded, color: '#6d4fd6' }, { flex: Math.max(p.tax, 0), color: '#8a847b' }]) +
      '<div class="lbl" style="display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:10px"><span><span class="sw" style="background:#2563eb"></span>Take-home ' + money(p.take) + '</span><span><span class="sw" style="background:#6d4fd6"></span>Deductions ' + money(p.ded) + '</span><span><span class="sw" style="background:#8a847b"></span>Income tax ' + money(p.tax) + '</span><span>Pay before anything ' + money(p.gross) + '</span></div></div>';

    h += '<div class="card"><div style="font-size:15px;font-weight:600">Equity: ESPP and stock vesting</div><div class="lbl" style="margin-bottom:12px">It arrives in lumps, so most months have none. We spread it evenly so your plan stays steady. Enter what you expect in each month.</div>' +
      '<div style="display:flex;align-items:flex-end;gap:6px;height:130px;border-bottom:1px solid #cfc8bd">' + p.eq.map(function (v, i) { return '<div title="' + M.MONTH_NAMES[i] + ' ' + money(v) + '" style="flex:1;height:' + (v ? Math.max(8, Math.round(v / maxEq * 120)) : 3) + 'px;background:' + (v ? '#0f9d7a' : '#d6d0c6') + ';border-radius:3px 3px 0 0"></div>'; }).join('') + '</div>' +
      '<div class="lbl" style="display:flex;gap:6px;margin-top:4px">' + M.MONTHS.map(function (m) { return '<div style="flex:1;text-align:center">' + m + '</div>'; }).join('') + '</div>';
    people.forEach(function (k) {
      h += '<div style="margin-top:14px;font-size:14px;font-weight:600">' + k + ' equity by month</div><div class="eqgrid">' + D.pp[k].eq.map(function (v, i) {
        return '<div><label for="eq-' + k + '-' + i + '">' + M.MONTHS[i] + '</label>' + numIn('eq-' + k + '-' + i, 'eq', v, { cls: '', k: k, i: i, step: 100, label: k + ' equity in ' + M.MONTH_NAMES[i] }) + '</div>';
      }).join('') + '</div>';
    });
    h += '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:16px;font-size:15px"><label for="eqrate" style="width:150px">Set aside for tax</label><input id="eqrate" type="range" min="20" max="50" step="1" value="' + D.eqRate + '" data-a="eqrate" style="flex:1"><span style="width:50px;text-align:right;font-weight:600">' + D.eqRate + '%</span></div>' +
      '<div class="lbl" style="margin-top:4px">22% is the flat federal rate normally withheld on equity. It does not cover Massachusetts (5%) or Medicare (1.45%), and your real bracket can be higher, so equity can leave a balance in April. Will I Owe can check that.</div>' +
      '<div aria-live="polite" class="tile" style="margin-top:12px;font-size:14px">' + (p.eqYear ? 'Equity this year ' + money(p.eqYear) + '. ' + (p.espp > 0 ? 'Your ' + money(p.espp) + ' of ESPP contributions already had tax taken out, so the ' + D.eqRate + '% set-aside is only on the other ' + money(p.eqTaxable) + '. ' : 'After a ' + D.eqRate + '% tax set-aside, ') + money(eqNet) + ' is yours to plan with, about ' + money(eqNet / 12) + ' a month. Your biggest month brings in ' + money(p.eqYear ? maxEq * eqNet / p.eqYear : 0) + '.' : 'No equity entered for this person yet.') + '</div></div>';
    return h;
  }

  function plan() {
    var s = M.summary(D), c = s.calc, meta = M.metaFor(D), gap = s.gap;
    var segs = M.CATS.map(function (k, i) { return { flex: s.cat[i], color: k.c }; });
    if (gap > 0) segs.push({ flex: gap, color: '#d6d0c6' });
    var badge = c.pool === 0 && s.used === 0 ? ['Nothing to plan yet', '#eeebe6', '#4a453e'] : gap === 0 ? ['Every dollar has a job', '#e3f4e8', '#1f6b37'] : gap > 0 ? [money(gap) + ' has no job yet', '#eeebe6', '#4a453e'] : [money(-gap) + ' more than you have', '#fdf0d8', '#7a4700'];
    var h = '<div class="card"><div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:10px"><div><div class="lbl">To put to work each month</div><div style="font-size:30px;font-weight:700">' + money(c.pool) + '</div></div>' +
      '<div aria-live="polite" style="font-size:14px;font-weight:600;padding:7px 12px;border-radius:9px;background:' + badge[1] + ';color:' + badge[2] + '">' + esc(badge[0]) + '</div></div>' +
      '<div style="margin-top:14px">' + bar(segs) + '</div><div class="grid3" style="margin-top:12px">' + M.CATS.map(function (k, i) { return '<div class="tile"><div class="lbl"><span class="sw" style="background:' + k.c + '"></span>' + k.n + '</div><div class="num">' + money(s.cat[i]) + '</div><div class="lbl">' + pct(s.cat[i], c.pool) + ' of the total</div></div>'; }).join('') + '</div>' +
      '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:14px"><span class="lbl">Start from</span>' + btn('preset', 'Balanced', { k: 'bal' }) + btn('preset', 'Buffer first', { k: 'buf' }) + (gap > 0 ? btn('fillbrok', 'Put the rest in Brokerage') : '') + '</div></div>';
    M.CATS.forEach(function (k, ci) {
      h += '<div style="display:flex;justify-content:space-between;align-items:baseline;padding:16px 4px 6px;font-size:16px;font-weight:600"><span><span class="sw" style="width:11px;height:11px;border-radius:3px;margin-right:8px;background:' + k.c + '"></span>' + k.n + '</span><span>' + money(s.cat[ci]) + ' a month <span class="lbl" style="font-weight:400">' + pct(s.cat[ci], c.pool) + '</span></span></div>';
      meta.forEach(function (m, i) {
        if (m.cat !== ci) return;
        var v = D.plan[i];
        var why = [
          m.max === 0 ? 'Enter your yearly IRA limit at the bottom of this page to use this slider.' : v >= m.max ? 'At your yearly limit, so extra goes elsewhere.' : 'Retirement savings with tax benefits. About ' + money(v * 12) + ' a year.',
          'Flexible investing, no limit. About ' + money(v * 12) + ' a year.',
          'Everyday savings for a cushion and short-term goals. About ' + money(v * 12) + ' a year. ' + (s.bufGap <= 0 ? 'Your 6-month emergency fund is already full.' : (v ? 'It also fills your 6-month emergency fund in about ' + Math.ceil(s.bufGap / v) + ' months.' : 'Add some to start filling your 6-month emergency fund.')),
          'Set aside so April holds no surprise. ' + money(v * 12) + ' a year.',
          'About ' + money(v * 12) + ' a year for gifts, trips and big days.',
          'Yours to spend, no questions asked.',
          'Andrew\'s to spend, no questions asked.'
        ][i];
        h += '<div class="card" style="padding:12px 18px;margin-bottom:8px"><div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px"><label for="plan-' + i + '" style="width:150px;font-size:15px"><span class="sw" style="background:' + M.SHADES[i] + '"></span>' + m.n + '</label>' +
          '<input id="plan-' + i + '" type="range" min="0" max="' + (i === 0 ? Math.max(m.max, v) : m.max) + '" step="25" value="' + v + '" data-a="plan" data-i="' + i + '"><span style="width:76px;text-align:right;font-weight:600">' + money(v) + '</span></div><div class="lbl" style="margin-top:2px">' + esc(why) + '</div></div>';
      });
    });
    h += '<div class="card"><div style="font-size:15px;font-weight:600;margin-bottom:8px">Your limits</div><div style="display:grid;grid-template-columns:1fr 130px;gap:8px 10px;align-items:center;font-size:14px;max-width:520px">' +
      '<label for="ira">IRA limit for both of you, per year</label>' + numIn('ira', 'ira', M.iraLimit(D), { cls: 'in', step: 500 }) +
      '<label for="fund">Emergency fund saved so far</label>' + numIn('fund', 'fund', D.fundSaved, { cls: 'in', step: 500 }) + '</div><div class="lbl" style="margin-top:8px">' + (D.iraYearly == null ? 'Set to ' + money(M.IRA_EACH) + ' each for ' + M.iraPeople(D) + ' ' + (M.iraPeople(D) === 1 ? 'person' : 'people') + (D.tax.status !== 'single' ? ' (married, so you can both contribute)' : '') + '. Type a number to change it. ' : '') + 'Check the current year\'s IRA limit and enter it here. The emergency fund target is six months of your bills.</div></div>';
    return h;
  }

  function scenarios() {
    var active = SC.find(function (x) { return x.id === U.activeId; });
    var notes = active
      ? '<div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><label for="scnote" style="font-size:15px;font-weight:600">Notes for ' + esc(active.label) + '</label><span id="notestat" class="lbl" aria-live="polite">' + (active.note ? 'Saved in this browser' : '') + '</span></div>' +
        '<textarea id="scnote" data-a="scnote" rows="4" placeholder="Why you tried this, what you assumed, what to check next." style="width:100%;box-sizing:border-box;margin-top:8px;padding:10px 12px;font:inherit;font-size:14px;border:1px solid #e3ddd2;border-radius:8px;resize:vertical">' + esc(active.note || '') + '</textarea></div>'
      : '<div class="card"><div style="font-size:15px;font-weight:600">Notes</div><div class="lbl" style="margin-top:2px">Open or save a scenario below to keep notes with it.</div></div>';
    var h = notes + '<div class="card"><div style="font-size:15px;font-weight:600">Save these numbers as a scenario</div><div class="lbl" style="margin:2px 0 10px">Try a change, like a raise, a new daycare cost or a different savings split. Save it, then compare it with other scenarios. Saved only in this browser.</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px"><input id="label" type="text" class="in" data-a="label" aria-label="Scenario name" placeholder="Name, e.g. After raise" value="' + esc(U.label) + '" style="flex:1;min-width:200px;text-align:left">' + btn('savescen', 'Save current numbers') + '</div>' +
      '<div aria-live="polite" class="lbl" style="margin-top:8px;color:var(--ink)">' + esc(U.msg) + '</div></div>';
    h += '<div class="card"><div style="font-size:15px;font-weight:600;margin-bottom:4px">Saved scenarios</div>' + (SC.length ? '' : '<div class="lbl">Nothing saved yet. Change some numbers on any tab, then save them here.</div>');
    SC.forEach(function (x) {
      h += '<div class="row2" style="padding:8px 0;flex-wrap:wrap"><input type="checkbox" data-a="cmp" data-k="' + x.id + '" aria-label="Compare ' + esc(x.label) + '" style="width:20px;height:20px"' + (U.cmp[x.id] ? ' checked' : '') + '>' +
        '<span style="flex:1;min-width:150px"><strong>' + esc(x.label) + '</strong> <span class="lbl">' + when(x.ts) + '</span> ' + (x.id === U.activeId ? '<span class="pill" style="background:#e8f0fe;color:#1d4ed8">Open now</span>' : '') + '</span>' +
        (U.confirmDel === x.id ? '<span style="display:flex;align-items:center;gap:6px"><span class="lbl">Delete this scenario?</span>' + btn('dodel', 'Delete', { k: x.id, sm: true }) + btn('keepdel', 'Keep', { sm: true }) + '</span>'
          : '<span style="display:flex;gap:6px">' + btn('openscen', 'Open', { k: x.id, sm: true }) + btn('updscen', 'Update', { k: x.id, sm: true }) + btn('askdel', 'Delete', { k: x.id, sm: true }) + '</span>') + '</div>';
    });
    h += '</div>';
    var cols = [{ head: 'Current numbers', sub: 'as on screen now', m: M.metrics(D), cur: true }].concat(SC.filter(function (x) { return U.cmp[x.id]; }).map(function (x) { return { head: x.label, sub: when(x.ts), m: M.metrics(fullOf(x.snap)), cur: false }; }));
    var rows = [['Money in', 'moneyIn', 'money'], ['Bills', 'bills', 'money'], ['Left to put to work', 'pool', 'money'], ['Retirement (401k, match, IRA)', 'retAmt', 'money'], ['Retirement, per year', 'retYr', 'money'], ['Investing (Brokerage)', 'inv', 'money'], ['Brokerage, per year', 'invYr', 'money'], ['Savings', 'sav', 'money'], ['Expenses', 'exp', 'money'], ['No job yet', 'gap', 'money'], ['Retirement saving, share of pay', 'ret', 'pct'], ['Emergency fund full in', 'months', 'text']];
    var cells = '<div></div>' + cols.map(function (cl) { return '<div style="font-weight:700;background:var(--tile)">' + esc(cl.head) + '<div class="lbl" style="font-weight:400;font-size:12px">' + esc(cl.sub) + '</div></div>'; }).join('');
    rows.forEach(function (r) {
      cells += '<div style="font-weight:600">' + r[0] + '</div>';
      cols.forEach(function (cl) {
        var v = cl.m[r[1]], cur = cols[0].m[r[1]];
        var text = r[2] === 'money' ? money(v) : r[2] === 'pct' ? v + '%' : v, sub = '', col = 'var(--muted)';
        if (!cl.cur && r[2] !== 'text') {
          var d = v - cur;
          sub = d === 0 ? 'Same as current' : (d > 0 ? '+' : '-') + (r[2] === 'pct' ? Math.abs(d) + ' pts' : money(Math.abs(d))) + ' vs current';
          if (r[1] === 'pool' && d !== 0) col = d > 0 ? 'var(--good)' : 'var(--warn)';
        }
        cells += '<div style="font-weight:' + (r[1] === 'pool' ? 700 : 400) + ';' + (cl.cur ? 'background:var(--bg)' : '') + '">' + esc(text) + '<div style="font-size:12px;font-weight:400;color:' + col + '">' + esc(sub) + '</div></div>';
      });
    });
    h += '<div class="card" style="overflow-x:auto"><div style="font-size:15px;font-weight:600">Compare</div><div class="lbl" style="margin:2px 0 8px">' + (cols.length > 1 ? 'Your current numbers on the left, then each ticked scenario with how it differs.' : 'Tick one or more saved scenarios to compare them with your current numbers.') + '</div><div class="cmp" style="grid-template-columns:190px repeat(' + cols.length + ',minmax(130px,1fr))">' + cells + '</div></div>';
    h += '<div class="card"><div style="font-size:15px;font-weight:600">Backup</div><div class="lbl" style="margin:2px 0 10px">Your numbers and scenarios live in this browser only. Download a backup to keep them or move them to another device.</div><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">' + btn('export', 'Download backup') +
      '<label class="btn" style="display:inline-flex;align-items:center">Import backup<input type="file" accept=".json,application/json" data-a="import" id="import" hidden></label>' + btn('clearall', 'Clear all my numbers') + '</div></div>';
    return h;
  }

  function page() {
    var active = SC.find(function (x) { return x.id === U.activeId; });
    var dirty = active && JSON.stringify(active.snap) !== JSON.stringify(snapOf());
    var note = active ? 'Scenario: ' + active.label + (dirty ? ', with unsaved changes.' : '.') : (SC.length ? 'No scenario open.' : 'Save scenarios from the Scenarios tab.');
    var tabs = [['home', 'Home'], ['budget', 'Budget'], ['income', 'Paychecks and equity'], ['plan', 'Plan'], ['scenarios', 'Scenarios']];
    var body = { home: home, budget: budget, income: income, plan: plan, scenarios: scenarios }[U.tab]();
    var width = (U.tab === 'budget' || U.tab === 'scenarios') ? 1040 : 820;
    return '<div class="wrap"><div class="head"><div><div class="brand">Money plan</div><div class="lbl">Your numbers stay in this browser. ' + esc(note) + '</div></div>' +
      '<nav class="tabs" aria-label="Screens">' + tabs.map(function (t) { return '<button class="tab" data-a="tab" data-k="' + t[0] + '" aria-pressed="' + (U.tab === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</nav></div>' +
      (D.sample ? '<div class="banner"><span>These are sample numbers so you can see how it works. Replace them with yours.</span><span style="display:flex;gap:8px">' + btn('clearall', 'Clear and start with mine') + btn('hidesample', 'Keep exploring') + '</span></div>' : '') +
      '<div class="content" style="max-width:' + width + 'px">' + body + '</div></div>';
  }

  /* ---------- drawing, keeping the cursor where it was ---------- */
  var restoring = false;
  // While a slider is being dragged, update the page in place so the slider you are holding is never replaced.
  function patch(oldN, newN, skip) {
    if (oldN === skip) return;
    if (oldN.nodeType !== newN.nodeType || oldN.nodeName !== newN.nodeName) { oldN.parentNode.replaceChild(newN, oldN); return; }
    if (oldN.nodeType === 3) { if (oldN.nodeValue !== newN.nodeValue) oldN.nodeValue = newN.nodeValue; return; }
    if (oldN.nodeType !== 1) return;
    var i, a;
    for (i = oldN.attributes.length - 1; i >= 0; i--) { a = oldN.attributes[i].name; if (!newN.hasAttribute(a)) oldN.removeAttribute(a); }
    for (i = 0; i < newN.attributes.length; i++) { a = newN.attributes[i]; if (oldN.getAttribute(a.name) !== a.value) oldN.setAttribute(a.name, a.value); }
    if (oldN.nodeName === 'INPUT' && oldN.type !== 'checkbox' && oldN.value !== newN.value) oldN.value = newN.value;
    if (oldN.nodeName === 'INPUT' && oldN.type === 'checkbox') oldN.checked = newN.checked;
    if (oldN.nodeName === 'SELECT') oldN.value = newN.value;
    var oc = oldN.childNodes, nc = newN.childNodes;
    if (oc.length !== nc.length) { oldN.innerHTML = newN.innerHTML; return; }
    for (i = 0; i < oc.length; i++) patch(oc[i], nc[i], skip);
  }
  function render() {
    var ae = document.activeElement, keep = null;
    if (ae && ae.type === 'range' && root.contains(ae)) {
      var tmp = document.createElement('div'); tmp.innerHTML = page();
      patch(root, tmp, ae);
      return;
    }
    if (ae && ae.id && root.contains(ae)) keep = { id: ae.id, val: ae.value, type: ae.type, ss: ae.selectionStart, se: ae.selectionEnd };
    var y = window.scrollY;
    root.innerHTML = page();
    window.scrollTo(0, y);
    if (keep) {
      var el = document.getElementById(keep.id);
      if (el) {
        restoring = true; el.focus(); restoring = false;
        if (keep.type === 'number' || keep.type === 'text') { el.value = keep.val; try { el.setSelectionRange(keep.ss, keep.se); } catch (e) { /* number inputs have no cursor */ } }
      }
    }
  }
  function changed() { S.saveData(D); render(); }
  function saveScen() { S.saveScenarios(SC); }

  /* ---------- events ---------- */
  var H = {
    // buttons
    tab: function (k) { U.tab = k; render(); window.scrollTo(0, 0); },
    goto: function (k) { U.tab = k; render(); window.scrollTo(0, 0); },
    who: function (k) { U.who = k; render(); },
    dedwho: function (k) { U.dedWho = k; render(); },
    htile: function (k) { U.htile = U.htile === k ? null : k; render(); },
    tile: function (k) { U.tile = U.tile === k ? null : k; render(); },
    mark: function () { U.markFixed = !U.markFixed; render(); },
    addded: function (k) { nid += 1; U.editing = 'x' + Date.now().toString(36) + nid; D.deds.push({ id: U.editing, n: '', owner: U.dedWho === 'Both' ? 'Winnie' : U.dedWho, tax: k, amt: 0, fixed: false, kind: 'cost', custom: true }); changed(); focusName(U.editing); },
    addbill: function (k) { nid += 1; U.editing = 'x' + Date.now().toString(36) + nid; D.bills.push({ id: U.editing, g: k, n: '', amt: 0, fixed: false, custom: true }); changed(); focusName(U.editing); },
    rmbill: function (k) { D.bills = D.bills.filter(function (x) { return x.id !== k; }); changed(); },
    rmded: function (k) { D.deds = D.deds.filter(function (x) { return x.id !== k; }); changed(); },
    preset: function (k) { D.plan = M.presetVals(M.calc(D).pool, k, D); D.iraKeep = D.plan[0]; changed(); },
    fillbrok: function () { var s = M.summary(D); D.plan[1] = Math.min(M.metaFor(D)[1].max, D.plan[1] + Math.max(0, s.gap)); changed(); },
    hidesample: function () { D.sample = false; changed(); },
    clearall: function () { if (!window.confirm('Clear every number and start with a blank plan? Your saved scenarios are kept.')) return; D = M.blankData(); U.activeId = null; changed(); },
    savescen: function () {
      var l = U.label.trim();
      if (!l) { U.msg = 'Give the scenario a name first.'; render(); return; }
      var ex = SC.find(function (x) { return x.label.toLowerCase() === l.toLowerCase(); });
      if (ex) { ex.snap = snapOf(); ex.ts = Date.now(); U.activeId = ex.id; U.cmp[ex.id] = true; U.msg = '"' + ex.label + '" already existed, so I updated it with your current numbers.'; }
      else { var id = 's' + Date.now().toString(36); SC.push({ id: id, label: l, ts: Date.now(), snap: snapOf() }); U.activeId = id; U.cmp[id] = true; U.msg = 'Saved "' + l + '".'; }
      U.label = ''; saveScen(); render();
    },
    openscen: function (k) { var x = SC.find(function (y) { return y.id === k; }); D = fullOf(x.snap); U.activeId = k; U.msg = 'Opened "' + x.label + '". Change numbers, then press Update to keep them.'; changed(); },
    updscen: function (k) { var x = SC.find(function (y) { return y.id === k; }); x.snap = snapOf(); x.ts = Date.now(); U.activeId = k; U.msg = 'Updated "' + x.label + '" with your current numbers.'; saveScen(); render(); },
    askdel: function (k) { U.confirmDel = k; render(); },
    keepdel: function () { U.confirmDel = null; render(); },
    dodel: function (k) { var x = SC.find(function (y) { return y.id === k; }); SC = SC.filter(function (y) { return y.id !== k; }); U.confirmDel = null; if (U.activeId === k) U.activeId = null; U.msg = 'Deleted "' + x.label + '".'; saveScen(); render(); },
    export: function () {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([S.exportAll(D, SC)], { type: 'application/json' }));
      a.download = 'money-plan-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      U.msg = 'Backup downloaded.'; render();
    },
    // typing
    bill: function (k, el) { D.bills.forEach(function (b) { if (b.id === k) b.amt = num(el.value); }); changed(); },
    editname: function (k) { U.editing = k; render(); var el = document.getElementById('billname-' + k) || document.getElementById('dedname-' + k); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } },
    billname: function (k, el) { U.editing = k; D.bills.forEach(function (b) { if (b.id === k) b.n = el.value; }); changed(); },
    ded: function (k, el) { D.deds.forEach(function (d) { if (d.id === k) d.amt = onCheck(d.owner) ? num(el.value) * freqOf(d.owner) / 12 : num(el.value); }); changed(); },
    dedbasis: function (k) {
      var p = k.split('|'), who = p[0], to = p[1];
      if (D.dedBasis[who] === to) return;
      var fr = freqOf(who);
      // The numbers you typed stay put; only what they mean changes.
      D.deds.forEach(function (d) { if (d.owner === who) d.amt = to === 'check' ? d.amt * fr / 12 : d.amt * 12 / fr; });
      D.dedBasis[who] = to; changed();
    },
    dedname: function (k, el) { U.editing = k; D.deds.forEach(function (d) { if (d.id === k) d.n = el.value; }); changed(); },
    gross: function (k, el) { D.pp[k].gross = num(el.value); changed(); },
    net: function (k, el) { D.pp[k].net = el.value.trim() === '' ? '' : num(el.value); changed(); },
    match: function (k, el) { D.pp[k].match = num(el.value); changed(); },
    eq: function (k, el) { D.pp[k].eq[Number(el.dataset.i)] = num(el.value); changed(); },
    eqrate: function (k, el) { D.eqRate = clamp(Number(el.value) || 22, 20, 50); changed(); },
    plan: function (k, el) { var i = Number(el.dataset.i); D.plan[i] = Math.min(M.metaFor(D)[i].max, num(el.value)); if (i === 0) D.iraKeep = D.plan[0]; changed(); },
    ira: function (k, el) { if (D.iraKeep == null) D.iraKeep = D.plan[0]; D.iraYearly = num(el.value); D.plan[0] = Math.min(D.iraKeep, M.metaFor(D)[0].max); changed(); },
    fund: function (k, el) { D.fundSaved = num(el.value); changed(); },
    label: function (k, el) { U.label = el.value; },
    scnote: function (k, el) {
      var x = SC.find(function (y) { return y.id === U.activeId; });
      if (!x) return;
      x.note = el.value; saveScen();
      var st = document.getElementById('notestat'); if (st) st.textContent = el.value ? 'Saved in this browser' : '';
    },
    // ticks, menus, files
    billfixed: function (k, el) { D.bills.forEach(function (b) { if (b.id === k) b.fixed = el.checked; }); changed(); },
    dedfixed: function (k, el) { D.deds.forEach(function (d) { if (d.id === k) d.fixed = el.checked; }); changed(); },
    dedowner: function (k) { D.deds.forEach(function (d) { if (d.id === k) d.owner = d.owner === 'Winnie' ? 'Andrew' : 'Winnie'; }); changed(); },
    taxstatus: function (k, el) { D.tax.status = ['mfj', 'single'].indexOf(el.value) >= 0 ? el.value : 'split'; changed(); },
    taxstatename: function (k, el) { D.tax.stateName = el.value === 'MA' ? 'MA' : 'other'; changed(); },
    taxkids: function (k, el) { D.tax.kids = Math.min(10, Math.floor(num(el.value))); changed(); },
    taxstate: function (k, el) { D.tax.state = Math.min(20, num(el.value)); changed(); },
    freq: function (k, el) {
      var was = freqOf(k), now = Number(el.value) || 24;
      if (onCheck(k)) D.deds.forEach(function (d) { if (d.owner === k) d.amt = d.amt * now / was; }); // keep the stub amounts as typed
      D.pp[k].freq = now; changed();
    },
    cmp: function (k, el) { U.cmp[k] = el.checked; render(); },
    import: function (k, el) {
      var f = el.files && el.files[0]; if (!f) return;
      f.text().then(function (txt) {
        var b = S.parseBackup(txt);
        if (!b) { U.msg = 'That file is not a backup from this app.'; render(); return; }
        D = normalize(b.data); var n = 0;
        b.scenarios.forEach(function (x) { if (x.snap && x.snap.bills) x.snap.bills = M.migrateBills(x.snap.bills); if (!SC.some(function (y) { return y.id === x.id; })) { SC.push(x); n++; } });
        U.activeId = null; saveScen(); U.msg = 'Backup restored. ' + n + ' new scenario' + (n === 1 ? '' : 's') + ' added.'; changed();
      });
    }
  };
  function kindOf(el) {
    if (el.tagName === 'BUTTON') return 'click';
    if (el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'file') return 'change';
    return 'input';
  }
  root.addEventListener('focusout', function (e) {
    var el = e.target;
    if (U.editing && el.classList && el.classList.contains('nameline') && el.value) { U.editing = null; setTimeout(render, 0); }
  });
  function focusName(id) { var el = document.getElementById('billname-' + id) || document.getElementById('dedname-' + id); if (el) el.focus(); }
  function isAmount(el) { return el.tagName === 'INPUT' && el.type === 'text' && el.getAttribute('inputmode') === 'decimal'; }
  // Clicking into an amount box selects what is in it, so typing replaces it instead of sitting behind a 0.
  root.addEventListener('focusin', function (e) {
    var el = e.target;
    if (restoring || !isAmount(el)) return;
    setTimeout(function () { if (document.activeElement === el) el.select(); }, 0);
  });
  function handle(e) {
    var el = e.target.closest ? e.target.closest('[data-a]') : null;
    if (!el || e.type !== kindOf(el)) return;
    if (e.type === 'input' && isAmount(el) && /^0+\d/.test(el.value)) el.value = el.value.replace(/^0+(?=\d)/, '');
    var fn = H[el.dataset.a]; if (fn) fn(el.dataset.k, el);
  }
  ['click', 'input', 'change'].forEach(function (t) { root.addEventListener(t, handle); });
  root.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'label') H.savescen(); });

  render();
})();
