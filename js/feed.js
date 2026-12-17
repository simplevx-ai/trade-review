// 과거 봉 받아오기(키 없이 공개 데이터, 읽기만).
//  - 나스닥: 하이퍼리퀴드 xyz:XYZ100(나스닥 선물 연습과 같은 시세). 봉 종류마다 최근 5000개까지.
//  - 코인: OKX BTC·ETH·SOL·XRP-USDT-SWAP(코인 선물 모의투자와 같은 시세). 펀딩비 기록(최근 약 3달)도.
//    시장 이름은 'nq' 또는 'btc:종목'(예 'btc:ETH'). 'btc'만 쓰면 비트코인.
const Feed = (() => {
  'use strict';
  const TF_MS = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 3600e3, '4h': 14400e3, '1d': 86400e3 };
  const OKX_BAR = { '1m': '1m', '5m': '5m', '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1Dutc' };
  const cache = new Map();

  async function getJSON(url, body) {
    const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    if (!r.ok) throw new Error('시세 서버 응답 ' + r.status);
    return r.json();
  }
  const toBar = (t, o, h, l, c, v) => ({ time: +t, open: +o, high: +h, low: +l, close: +c, volume: +v });

  async function nq(tf, from, to) {
    const rows = await getJSON('https://api.hyperliquid.xyz/info', { type: 'candleSnapshot', req: { coin: 'xyz:XYZ100', interval: tf, startTime: Math.floor(from), endTime: Math.floor(to) } });
    return (Array.isArray(rows) ? rows : []).map((r) => toBar(r.t, r.o, r.h, r.l, r.c, r.v)).sort((a, b) => a.time - b.time);
  }
  const coinOf = (app) => (/^btc:(BTC|ETH|SOL|XRP)$/.test(app || '') ? app.slice(4) : 'BTC');
  async function btc(tf, from, to, coin) {
    const ms = TF_MS[tf], out = new Map();
    let after = Math.floor(to) + ms;
    for (let i = 0; i < 12; i++) {
      const j = await getJSON('https://www.okx.com/api/v5/market/history-candles?instId=' + (coin || 'BTC') + '-USDT-SWAP&bar=' + OKX_BAR[tf] + '&limit=100&after=' + after);
      const d = j.data || [];
      if (!d.length) break;
      for (const r of d) { const t = +r[0]; if (t >= from - ms && t <= to) out.set(t, toBar(r[0], r[1], r[2], r[3], r[4], r[6])); }
      after = +d[d.length - 1][0];
      if (after <= from) break;
    }
    return [...out.values()].sort((a, b) => a.time - b.time);
  }
  const oldest = (app, tf) => (app === 'nq' ? Date.now() - 4990 * TF_MS[tf] : 0);

  // 거래 기간에 맞는 봉 고르기: 앞쪽 지표 계산용 봉 + 거래 기간 + 뒤쪽 봉 합쳐 너무 많지 않게
  function pickTf(app, from, to) {
    const span = Math.max(to - from, 60e3);
    for (const tf of ['1m', '5m', '15m', '1h', '4h', '1d']) {
      const ms = TF_MS[tf];
      if (span / ms > 260) continue;
      if (from - 220 * ms < oldest(app, tf)) continue;
      return tf;
    }
    return '1d';
  }
  async function bars(app, tf, from, to) {
    const k = app + tf + Math.floor(from / TF_MS[tf]) + ':' + Math.floor(to / TF_MS[tf]);
    if (cache.has(k)) return cache.get(k);
    const p = (app === 'nq' ? nq(tf, from, to) : btc(tf, from, to, coinOf(app))).catch((e) => { cache.delete(k); throw e; });
    cache.set(k, p);
    return p;
  }
  // 거래 하나에 필요한 봉: 진입 220봉 전 ~ 정리 40봉 뒤(지금보다 뒤는 없음)
  async function forTrade(tr) {
    const end = tr.closedAt || Date.now();
    const tf = pickTf(tr.app, tr.openedAt, end);
    const ms = TF_MS[tf];
    const from = tr.openedAt - 220 * ms, to = Math.min(Date.now(), end + 40 * ms);
    return { tf, ms, bars: await bars(tr.app === 'nq' ? 'nq' : 'btc:' + (tr.coin || 'BTC'), tf, from, to) };
  }
  // 최근 시장(장면 찾기용)
  async function recent(app, tf, n) {
    const ms = TF_MS[tf], to = Date.now();
    return bars(app, tf, to - n * ms, to);
  }
  async function funding(from, to, coin) {
    const out = [];
    let after = to + 1;
    for (let i = 0; i < 10; i++) {
      const j = await getJSON('https://www.okx.com/api/v5/public/funding-rate-history?instId=' + (coin || 'BTC') + '-USDT-SWAP&limit=100&after=' + after);
      const d = j.data || [];
      if (!d.length) break;
      for (const x of d) { const t = +x.fundingTime; if (t >= from && t <= to) out.push({ t, rate: +(x.realizedRate || x.fundingRate) }); }
      after = +d[d.length - 1].fundingTime;
      if (after < from) break;
    }
    return out.sort((a, b) => a.t - b.t);
  }
  return { TF_MS, pickTf, bars, forTrade, recent, funding };
})();
