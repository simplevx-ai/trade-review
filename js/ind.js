// 지표 계산(화면과 상관없는 숫자만). 봉 = {time, open, high, low, close, volume} 오래된 것부터.
const Ind = (() => {
  'use strict';
  function ema(v, n) {
    const out = new Array(v.length).fill(null), k = 2 / (n + 1);
    let e = null;
    for (let i = 0; i < v.length; i++) {
      if (v[i] == null) continue;
      e = e == null ? v[i] : v[i] * k + e * (1 - k);
      if (i >= n - 1) out[i] = e;
    }
    return out;
  }
  function sma(v, n) {
    const out = new Array(v.length).fill(null);
    let s = 0;
    for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; if (i >= n - 1) out[i] = s / n; }
    return out;
  }
  // ATR(와일더 평균)
  function atr(b, n) {
    n = n || 14;
    const out = new Array(b.length).fill(null);
    let a = null;
    for (let i = 0; i < b.length; i++) {
      const tr = i === 0 ? b[i].high - b[i].low : Math.max(b[i].high - b[i].low, Math.abs(b[i].high - b[i - 1].close), Math.abs(b[i].low - b[i - 1].close));
      if (i < n) { a = (a || 0) + tr / n; if (i === n - 1) out[i] = a; continue; }
      a = (a * (n - 1) + tr) / n; out[i] = a;
    }
    return out;
  }
  // VWAP: 하루마다 새로 시작(resetHourUtc 시각 기준)
  function vwap(b, resetHourUtc) {
    const out = new Array(b.length).fill(null);
    let pv = 0, vv = 0, day = null;
    for (let i = 0; i < b.length; i++) {
      const d = Math.floor((b[i].time - (resetHourUtc || 0) * 3600e3) / 86400e3);
      if (d !== day) { day = d; pv = 0; vv = 0; }
      const tp = (b[i].high + b[i].low + b[i].close) / 3, v = b[i].volume || 0;
      pv += tp * v; vv += v;
      out[i] = vv > 0 ? pv / vv : tp;
    }
    return out;
  }
  // 스윙 고점·저점(양옆 k개 봉보다 높/낮은 봉)
  function swings(b, k) {
    k = k || 3;
    const hi = [], lo = [];
    for (let i = k; i < b.length - k; i++) {
      let h = true, l = true;
      for (let j = 1; j <= k; j++) {
        if (b[i].high <= b[i - j].high || b[i].high < b[i + j].high) h = false;
        if (b[i].low >= b[i - j].low || b[i].low > b[i + j].low) l = false;
      }
      if (h) hi.push(i);
      if (l) lo.push(i);
    }
    return { hi, lo };
  }
  // 시각 → 그 시각이 들어 있는 봉 번호
  function idxAt(b, t) {
    let lo = 0, hi = b.length - 1, ans = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m].time <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
    return ans;
  }
  // 한 번에 계산
  function all(b, opt) {
    opt = opt || {};
    const c = b.map((x) => x.close), v = b.map((x) => x.volume || 0);
    return { ema20: ema(c, 20), ema50: ema(c, 50), ema200: ema(c, 200), atr: atr(b, 14), vwap: vwap(b, opt.vwapHour || 0), vsma: sma(v, 20), sw: swings(b, 3) };
  }
  return { ema, sma, atr, vwap, swings, idxAt, all };
})();
if (typeof module !== 'undefined') module.exports = Ind;
