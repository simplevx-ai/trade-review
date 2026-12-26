// 과거 봉 받아오기(키 없이 공개 데이터, 읽기만).
//  - 나스닥: 하이퍼리퀴드 xyz:XYZ100(나스닥 선물 연습과 같은 시세). 봉 종류마다 최근 5000개까지.
//  - 코인: OKX BTC·ETH·SOL·XRP-USDT-SWAP(코인 선물 모의투자와 같은 시세). 옛 시기는 바이낸스·비트스탬프(v0.4.0). 펀딩비도 OKX 3달 전은 바이낸스.
//  - 나스닥 옛 재생 거래: 집 PC 10년 자료(hist.js)가 연결돼 있으면 그 1분봉(v0.4.0).
//    시장 이름은 'nq' 또는 'btc:종목'(예 'btc:ETH'). 'btc'만 쓰면 비트코인.
const Feed = (() => {
  'use strict';
  const TF_MS = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 3600e3, '4h': 14400e3, '1d': 86400e3 };
  const OKX_BAR = { '1m': '1m', '5m': '5m', '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1Dutc' };
  const cache = new Map();

  // gate.js의 20초 제한은 GET에만 걸려서, POST(하이퍼리퀴드)는 여기서 20초를 두고 오류 글도 우리말로 바꾼다
  async function getJSON(url, body) {
    const ac = body ? new AbortController() : null, cut = ac && setTimeout(() => ac.abort(), 20000);
    try {
      const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal } : { cache: 'no-store' });
      if (!r.ok) throw new Error('시세 서버 응답 ' + r.status);
      const j = await r.json();
      // OKX는 바쁠 때 정상 응답(200)에 오류 번호만 담아 보내기도 한다(빈 자료로 잘못 보지 않게)
      if (j && typeof j.code === 'string' && j.code !== '0') throw new Error('시세 서버가 바빠요 ' + j.code);
      return j;
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? '인터넷이 느려서 답을 받지 못했어요' : e instanceof SyntaxError ? '시세 서버가 엉뚱한 답을 보냈어요' : body && e instanceof TypeError ? '인터넷 연결을 확인해 주세요' : e.message);
    } finally { if (cut) clearTimeout(cut); }
  }
  const toBar = (t, o, h, l, c, v) => ({ time: +t, open: +o, high: +h, low: +l, close: +c, volume: +v });

  async function nq(tf, from, to) {
    // 집 PC 10년 자료(hist.js)가 연결돼 있고 그 기간을 덮으면 그쪽 1분봉을 묶어 씀(옛 재생 거래)
    if (typeof Hist !== 'undefined' && Hist.ready && to <= Hist.to && to > Hist.from) return Hist.between(tf, Math.max(from, Hist.from), to);
    const rows = await getJSON('https://api.hyperliquid.xyz/info', { type: 'candleSnapshot', req: { coin: 'xyz:XYZ100', interval: tf, startTime: Math.floor(from), endTime: Math.floor(to) } });
    if (!Array.isArray(rows)) throw new Error('시세 서버가 엉뚱한 답을 보냈어요');
    return rows.map((r) => toBar(r.t, r.o, r.h, r.l, r.c, r.v)).sort((a, b) => a.time - b.time);
  }
  const coinOf = (app) => (/^btc:(BTC|ETH|SOL|XRP)$/.test(app || '') ? app.slice(4) : 'BTC');
  // ---- 코인 10년 과거(v0.4.0): OKX 1분봉은 2020년(솔라나 2021년)부터라, 그 전은 바이낸스 선물 → 바이낸스 현물 → 비트스탬프 순서로(코인 선물 모의투자 v0.7.0과 같음) ----
  const U = Date.UTC;
  const OLD = [
    { id: 'okx', from: { BTC: U(2020, 0, 1), ETH: U(2020, 0, 1), XRP: U(2020, 0, 1), SOL: U(2021, 0, 22) } },
    { id: 'bnf', from: { BTC: U(2019, 8, 8, 18), ETH: U(2019, 10, 27, 8), XRP: U(2020, 0, 6, 9), SOL: U(2020, 8, 14, 7) } },
    { id: 'bns', from: { BTC: U(2017, 7, 17, 4), ETH: U(2017, 7, 17, 4), XRP: U(2018, 4, 4, 9), SOL: U(2020, 7, 11, 6) } },
    { id: 'bst', from: { BTC: U(2016, 11, 1), ETH: U(2017, 7, 17), XRP: U(2017, 0, 1) } },
  ];
  const BST_STEP = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
  // endMs 전 봉(오래된 것부터): endMs 전 자료가 있는 가장 좋은 곳에서
  async function before(tf, endMs, k) {
    let err = null;
    for (const s of OLD) {
      const f = s.from[k];
      if (f == null || f >= endMs) continue;
      try {
        let bars;
        if (s.id === 'okx') {
          const j = await getJSON('https://www.okx.com/api/v5/market/history-candles?instId=' + k + '-USDT-SWAP&bar=' + OKX_BAR[tf] + '&limit=100&after=' + endMs);
          bars = (j.data || []).map((r) => toBar(r[0], r[1], r[2], r[3], r[4], r[6])).reverse();
        } else if (s.id === 'bst') {
          const j = await getJSON('https://www.bitstamp.net/api/v2/ohlc/' + k.toLowerCase() + 'usd/?step=' + BST_STEP[tf] + '&limit=1000&end=' + Math.floor((endMs - 1) / 1000));
          bars = ((j.data && j.data.ohlc) || []).map((r) => toBar(r.timestamp * 1000, r.open, r.high, r.low, r.close, r.volume)).sort((a, b) => a.time - b.time);
        } else {
          const base = s.id === 'bnf' ? 'https://fapi.binance.com/fapi/v1/klines' : 'https://api.binance.com/api/v3/klines';
          const rows = await getJSON(base + '?symbol=' + k + 'USDT&interval=' + tf + '&limit=1000&endTime=' + (endMs - 1));
          if (!Array.isArray(rows)) throw new Error('시세 서버가 엉뚱한 답을 보냈어요');
          bars = rows.map((r) => toBar(r[0], r[1], r[2], r[3], r[4], r[5]));
        }
        bars = bars.filter((b) => b.time < endMs);
        if (bars.length) return bars;
      } catch (e) { err = e; }
    }
    if (err) throw err;
    return [];
  }
  async function btc(tf, from, to, coin) {
    const k = coin || 'BTC', ms = TF_MS[tf], out = new Map();
    let end = Math.floor(to) + ms;
    for (let i = 0; i < 20 && end > from - ms; i++) {
      const d = await before(tf, end, k);
      if (!d.length) break;
      for (const b of d) if (b.time >= from - ms && b.time <= to) out.set(b.time, b);
      end = d[0].time;
    }
    return [...out.values()].sort((a, b) => a.time - b.time);
  }
  // 하이퍼리퀴드는 봉마다 최근 5000개만 줌(나스닥). 코인은 10년 거의 다 됨
  const oldest = (app, tf) => (app === 'nq' ? Date.now() - 4990 * TF_MS[tf] : 0);

  // 거래 기간에 맞는 봉 고르기: 앞쪽 지표 계산용 봉 + 거래 기간 + 뒤쪽 봉 합쳐 너무 많지 않게
  function pickTf(app, from, to) {
    const span = Math.max(to - from, 60e3);
    for (const tf of ['1m', '5m', '15m', '1h', '4h', '1d']) {
      const ms = TF_MS[tf];
      if (span / ms > 260) continue;
      if (app === 'nq' && typeof Hist !== 'undefined' && Hist.ready && from - 220 * ms >= Hist.from && to <= Hist.to) return tf; // 집 PC 10년 자료
      if (from - 220 * ms < oldest(app, tf)) continue;
      return tf;
    }
    return '1d';
  }
  async function bars(app, tf, from, to) {
    const k = app + tf + Math.floor(from / TF_MS[tf]) + ':' + Math.floor(to / TF_MS[tf]);
    if (cache.has(k)) return cache.get(k);
    const p = (app === 'nq' ? nq(tf, from, to) : btc(tf, from, to, coinOf(app))).then((b) => { if (!b.length) cache.delete(k); return b; }).catch((e) => { cache.delete(k); throw e; });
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
    const b = await bars(app, tf, to - n * ms, to);
    if (!b.length) throw new Error('받은 시세가 비어 있어요');
    return b;
  }
  async function funding(from, to, coin) {
    const k = coin || 'BTC', out = [];
    let after = to + 1;
    for (let i = 0; i < 10; i++) {
      const j = await getJSON('https://www.okx.com/api/v5/public/funding-rate-history?instId=' + k + '-USDT-SWAP&limit=100&after=' + after);
      const d = j.data || [];
      if (!d.length) break;
      for (const x of d) { const t = +x.fundingTime; if (t >= from && t <= to) out.push({ t, rate: +(x.realizedRate || x.fundingRate) }); }
      after = +d[d.length - 1].fundingTime;
      if (after < from) break;
    }
    out.sort((a, b) => a.t - b.t);
    // OKX는 최근 약 3달만 줘서, 그 전은 바이낸스 선물 펀딩비(2019-09부터)로 채움
    const okxFirst = out.length ? out[0].t : Infinity;
    if (okxFirst > from + 8 * 3600e3) {
      try {
        const add = [];
        let st = from;
        const end = Math.min(to, okxFirst - 1);
        for (let i = 0; i < 6 && st < end; i++) {
          const d = await getJSON('https://fapi.binance.com/fapi/v1/fundingRate?symbol=' + k + 'USDT&limit=1000&startTime=' + st + '&endTime=' + end);
          if (!Array.isArray(d) || !d.length) break;
          for (const x of d) add.push({ t: Math.round(+x.fundingTime / 60e3) * 60e3, rate: +x.fundingRate });
          st = +d[d.length - 1].fundingTime + 1;
          if (d.length < 1000) break;
        }
        return add.filter((x) => x.t < okxFirst).concat(out);
      } catch (e) { /* 바이낸스 기록을 못 받으면 OKX 것만 */ }
    }
    return out;
  }
  return { TF_MS, pickTf, bars, forTrade, recent, funding };
})();
