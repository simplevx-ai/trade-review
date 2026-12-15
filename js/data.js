// 기록 가져오기: 나스닥 선물 연습(nqsim-v1)·코인 선물 모의투자(btcsim-v1)가 폰(브라우저)에 저장한 기록을 읽는다.
// 세 앱이 같은 주소(simplevx-ai.github.io)라 따로 옮기지 않아도 바로 읽힌다. 다른 기기 기록은 파일로 가져온다.
// 읽기만 하고 두 앱의 기록은 절대 바꾸지 않는다.
const Data = (() => {
  'use strict';
  const KEYS = { nq: 'nqsim-v1', btc: 'btcsim-v1' };
  const IMP = 'tradereview-import-v1';
  const NQ_MULT = { NQ: 20, MNQ: 2 };

  function rawOf(app) {
    let own = null, imp = null;
    try { own = JSON.parse(localStorage.getItem(KEYS[app]) || 'null'); } catch (e) { own = null; }
    try { imp = (JSON.parse(localStorage.getItem(IMP) || '{}') || {})[app] || null; } catch (e) { imp = null; }
    return { own, imp };
  }

  // 가져온 파일(두 앱의 저장 내용 통째) 저장: {nq?, btc?}
  function importText(text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { return { ok: false, msg: '파일을 읽지 못했어요(JSON 아님)' }; }
    const cur = (() => { try { return JSON.parse(localStorage.getItem(IMP) || '{}') || {}; } catch (e) { return {}; } })();
    let n = 0;
    const put = (app, v) => { if (v && v.S && Array.isArray(v.S.posHist)) { cur[app] = v; n++; } };
    if (j.nqsim || j.btcsim) { put('nq', j.nqsim); put('btc', j.btcsim); }
    else if (j.S && j.S.kind === 'nq') put('nq', j);
    else if (j.S && Array.isArray(j.S.posHist)) put(j.S.spec ? 'nq' : 'btc', j);
    if (!n) return { ok: false, msg: '두 앱의 기록이 아니에요' };
    try { localStorage.setItem(IMP, JSON.stringify(cur)); } catch (e) { return { ok: false, msg: '저장 공간이 모자라요' }; }
    return { ok: true, msg: n + '개 앱 기록을 가져왔어요' };
  }
  function clearImport() { localStorage.removeItem(IMP); }
  // 지금 이 기기의 두 앱 기록을 파일로 내보내기(다른 기기에서 가져오기용)
  function exportText() {
    const o = { by: 'trade-review', at: Date.now() };
    for (const app of ['nq', 'btc']) { const r = rawOf(app).own; if (r) o[app === 'nq' ? 'nqsim' : 'btcsim'] = r; }
    return JSON.stringify(o);
  }

  // 계좌 하나(S)에서 거래 목록 만들기
  function tradesOf(app, S, acct, src) {
    if (!S || !Array.isArray(S.posHist)) return [];
    const fills = (S.fills || []).slice().sort((a, b) => a.t - b.t);
    const bills = (S.bills || []).slice().sort((a, b) => a.t - b.t);
    const cashAt = (t) => { let v = null; for (const b of bills) { if (b.t <= t) v = b.bal; else break; } return v; };
    const out = [];
    const one = (h, open) => {
      const side = h.side;
      const t0 = h.openedAt, t1 = open ? Date.now() : h.closedAt;
      const inst = app === 'nq' ? (h.inst || (S.spec && S.spec.name) || 'NQ') : 'BTCUSDT';
      const mult = app === 'nq' ? (NQ_MULT[inst] || (S.spec && S.spec.mult) || 20) : 1;
      const mine = fills.filter((f) => f.ps === side && f.t >= t0 - 1 && f.t <= t1 + 1);
      let lots = Array.isArray(h.lots) && h.lots.length ? h.lots.map((l) => ({ n: l.n, qty: l.qty, px: l.px, t: l.t })) : mine.filter((f) => /진입|추매/.test(f.act || '')).map((f, i) => ({ n: i + 1, qty: f.qty, px: f.px, t: f.t }));
      if (!lots.length && h.openAvg) lots = [{ n: 1, qty: h.maxQty, px: h.openAvg, t: t0 }];
      const exits = mine.filter((f) => !/진입|추매/.test(f.act || '')).map((f) => ({ qty: f.qty, px: f.px, t: f.t, pnl: f.pnl, act: f.act }));
      const eq0 = h.eq0 != null ? h.eq0 : (() => { const c = cashAt(t0); return c != null ? c : null; })();
      const liq = /강제/.test(h.how || '');
      const im1 = app === 'nq' ? ((S.spec && S.spec.im) || (inst === 'MNQ' ? 4054 : 40541)) : null;
      const notional = (h.maxQty || 0) * (h.openAvg || 0) * mult;
      out.push({
        key: app + ':' + acct + ':' + (h.id || t0) + ':' + t0,
        app, acct, src, inst, mult, side, open: !!open,
        openedAt: t0, closedAt: open ? null : h.closedAt, holdMs: (open ? Date.now() : h.closedAt) - t0,
        maxQty: h.maxQty, openAvg: h.openAvg, closeAvg: h.closeAvg, net: open ? null : h.net, fees: h.fees || 0, funding: h.funding || 0,
        how: open ? '진행 중' : (h.how || '정리'), liq, adds: h.adds || lots.length, reduces: h.reduces || exits.length,
        mae: h.minPnl, mfe: h.maxPnl, lots, exits, sl: h.sl, tp: h.tp, slEver: h.slEver, eq0, liq0: h.liq0,
        lev: h.lev || null, mode: h.mode || 'cross', im1, notional,
      });
    };
    for (const h of S.posHist) one(h, false);
    for (const k of ['long', 'short']) {
      const p = S.pos && S.pos[k];
      if (p && p.qty > 0) one(Object.assign({}, p, { openAvg: p.openCost / Math.max(p.openQty, 1e-9), maxQty: p.maxQty || p.qty, how: '진행 중', closedAt: null, lev: p.lev }), true);
    }
    return out;
  }

  // 고른 앱·계좌의 모든 거래(최근 것부터)
  function load(opt) {
    opt = opt || {};
    const apps = opt.app && opt.app !== 'all' ? [opt.app] : ['nq', 'btc'];
    const accts = opt.acct === 'replay' ? ['R'] : opt.acct === 'all' ? ['S', 'R'] : ['S'];
    const out = [], info = {};
    for (const app of apps) {
      const { own, imp } = rawOf(app);
      const raw = own || imp;
      info[app] = { has: !!raw, from: own ? '이 기기' : imp ? '가져온 파일' : '없음', seed: raw && raw.S ? raw.S.seed : null, cash: raw && raw.S ? raw.S.cash : null, deposits: raw && raw.S ? raw.S.deposits || 0 : 0 };
      if (!raw) continue;
      for (const a of accts) out.push(...tradesOf(app, raw[a], a === 'S' ? 'live' : 'replay', own ? 'own' : 'imp'));
    }
    out.sort((a, b) => b.openedAt - a.openedAt);
    return { trades: out, info };
  }

  // 연동 점검: 같은 주소·같은 브라우저의 두 연습 앱 기록이 보이는지
  function linkStatus() {
    const out = {};
    for (const app of ['nq', 'btc']) {
      const { own, imp } = rawOf(app);
      const one = (raw) => { if (!raw || !raw.S) return null; const S = raw.S; const fills = (S.fills || []).concat((raw.R && raw.R.fills) || []); const last = fills.reduce((m, f) => Math.max(m, f.t || 0), 0); const open = S.pos ? ['long', 'short'].filter((k) => S.pos[k] && S.pos[k].qty > 0).length : 0; return { trades: (S.posHist || []).length + ((raw.R && raw.R.posHist) || []).length, open, last, inst: S.inst || null }; };
      out[app] = { key: KEYS[app], own: one(own), imp: one(imp) };
    }
    return out;
  }

  return { load, importText, clearImport, exportText, linkStatus, KEYS };
})();
if (typeof module !== 'undefined') module.exports = Data;
