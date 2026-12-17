// 매매 복기 분석(숫자만, 화면과 상관없음). 연습 기록을 공부용으로 되짚는다 — 실제 매수·매도 권유가 아니다.
// 기준 숫자는 R(맨 위)에 모았다. 출처는 화면의 '규칙' 탭에 적었다.
const Analyze = (() => {
  'use strict';
  const R = {
    riskPct: 1,          // 한 번에 잃어도 되는 돈: 계좌의 1% (보수적 기본, 2%가 위쪽 한계)
    riskMax: 2,          // 이보다 크면 '너무 큼'
    stopAtr: 2,          // 손절을 안 정했을 때 가정하는 손절 거리 = ATR 2배
    tightAtr: 0.5,       // 손절이 ATR 0.5배보다 가까우면 보통 흔들림에 걸림
    wideAtr: 4,          // ATR 4배보다 멀면 손절이 너무 넓음
    chaseAtr: 2,         // 진입가가 20EMA에서 ATR 2배 넘게 떨어져 있으면 '추격'
    impulseAtr: 3,       // 진입 직전 3봉 사이 ATR 3배 넘게 움직였으면 '급등·급락 뒤 따라 들어감'
    pyramidN: 0.5,       // 추가 진입 후보: 처음 진입가에서 유리하게 ATR 0.5배마다(터틀 방식), 최대 3번
    pyramidMax: 3,
    levWarn: { nq: 3, btc: 3 },   // 계좌 대비 실제 레버리지(명목 ÷ 계좌) 경고 — 초보 코인 2~5배(OKX·코인엑스 안내)
    levBad: { nq: 5, btc: 5 },
    revengeMs: 15 * 60e3, // 손실로 끝내고 15분 안에 다시 들어가면 '복수 매매' 의심
    dayLossPct: 2,       // 하루 손실 한도(계좌의 2%) — 서킷 브레이커
    coolStreak: 3,       // 3번 연속 손실이면 쉬기
    capture: 0.3,        // 가장 좋았을 때 이익의 30%도 못 가져가면 '너무 일찍/늦게 나옴'
    volSpike: 3,         // 거래량이 20봉 평균의 3배 이상
    spikeRangeAtr: 1.5,  // 그 봉 길이가 ATR 1.5배 이상
    lookHi: 20,          // 직전 20봉 최고가 돌파
    fwd: 12,             // 장면 뒤 12봉을 지켜봄
    retestBars: 24,      // 24봉 안에 출발점까지 되돌아오는지
    styleMs: { scalp: 15 * 60e3, day: 24 * 3600e3 },
  };
  const sgn = (side) => (side === 'long' ? 1 : -1);
  const fin = (x) => typeof x === 'number' && isFinite(x);

  // ---------------- 보유 스타일 ----------------
  function styleOf(ms) { return ms < R.styleMs.scalp ? 'scalp' : ms < R.styleMs.day ? 'day' : 'swing'; }
  const STYLE_KO = { scalp: '스캘핑(15분 안)', day: '단타(하루 안)', swing: '스윙(하루 넘게)' };

  // ---------------- 차트 없이 할 수 있는 점검 ----------------
  function lite(tr) {
    const d = sgn(tr.side), m = [], good = [];
    // 추가 진입: 물타기(손실 중 추가) vs 불타기(이익 중 추가)
    let q = 0, cost = 0, avgDown = 0, pyramid = 0;
    const addNotes = [];
    for (const l of tr.lots) {
      if (q > 0) {
        const avg = cost / q;
        const better = d * (l.px - avg) > 0; // 롱인데 평균보다 높게 = 이익 중 추가
        if (better) { pyramid++; addNotes.push({ t: l.t, px: l.px, ok: true, txt: l.n + '차: 이익 중 추가(불타기)' }); }
        else { avgDown++; addNotes.push({ t: l.t, px: l.px, ok: false, txt: l.n + '차: 손실 중 추가(물타기) — 평균 ' + avg.toFixed(2) }); }
      }
      q += l.qty; cost += l.qty * l.px;
    }
    if (avgDown) m.push({ k: 'avgdown', w: Math.min(30, 15 * avgDown), t: '물타기 ' + avgDown + '번', d: '손실 중에 더 샀어요. 틀린 방향에 돈을 더 키워 청산 거리가 가까워집니다. 추가는 이익 중에만(불타기).' });
    if (pyramid) good.push('이익 중에 추가(불타기) ' + pyramid + '번');
    // 손절
    if (!tr.slEver) m.push({ k: 'nostop', w: 20, t: '손절 없음', d: '손절 가격을 정하지 않았어요. 손실이 어디서 멈출지 모르면 결국 청산이 손절이 됩니다.' });
    else good.push('손절 가격을 정함');
    // 크기(계좌 대비)
    const eq0 = tr.eq0;
    let effLev = null, marginPct = null;
    if (fin(eq0) && eq0 > 0) {
      effLev = tr.notional / eq0;
      marginPct = tr.app === 'nq' ? (tr.maxQty * (tr.im1 || 0)) / eq0 * 100 : (tr.lev ? tr.notional / tr.lev / eq0 * 100 : null);
      const iso = tr.app === 'btc' && tr.mode === 'isolated' && tr.lev > 0;
      if (iso && tr.lev >= R.levWarn.btc) m.push({ k: 'lev', w: tr.lev >= R.levBad.btc ? 25 : 10, t: '격리 ' + tr.lev + '배', d: '격리 ' + tr.lev + '배는 가격이 약 ' + (100 / tr.lev).toFixed(1) + '%만 반대로 가도 이 포지션 증거금이 0원이 됩니다(계좌 전체로는 ' + effLev.toFixed(1) + '배 크기).' });
      else if (!iso && effLev >= R.levBad[tr.app]) m.push({ k: 'lev', w: 25, t: '레버리지 과다(계좌의 ' + effLev.toFixed(1) + '배)', d: '포지션 크기가 계좌 돈의 ' + effLev.toFixed(1) + '배예요. 가격이 ' + (100 / effLev).toFixed(1) + '%만 반대로 가도 계좌가 0원이 됩니다.' });
      else if (!iso && effLev >= R.levWarn[tr.app]) m.push({ k: 'lev', w: 10, t: '레버리지 큼(계좌의 ' + effLev.toFixed(1) + '배)', d: '가격이 ' + (100 / effLev).toFixed(1) + '% 반대로 가면 계좌가 0원입니다.' });
    }
    // 이익을 손실로 끝냄
    if (!tr.open && fin(tr.mfe) && tr.mfe > 0 && tr.net < 0 && fin(eq0) && tr.mfe > eq0 * 0.003) m.push({ k: 'giveback', w: 10, t: '이익 중이던 거래를 손실로 끝냄', d: '한때 +' + tr.mfe.toFixed(2) + '까지 갔다가 ' + tr.net.toFixed(2) + '로 끝났어요. 이익이 손절 거리만큼 나면 손절을 본전으로 올리는 규칙이 도움이 됩니다.' });
    if (tr.liq) m.push({ k: 'liq', w: 25, t: '강제청산', d: '계좌(증거금)가 0원이 되어 남은 포지션이 반대매매로 모두 정리됐어요.' });
    // R 배수: 손절을 정했을 때만(처음 진입가~손절 × 처음 수량)
    let r = null;
    if (!tr.open && tr.slEver && fin(tr.sl) && tr.lots.length) { const risk = Math.abs(tr.lots[0].px - tr.sl) * tr.lots[0].qty * tr.mult; if (risk > 0) r = tr.net / risk; }
    if (tr._revenge) m.push({ k: 'revenge', w: 15, t: '손실 직후 바로 재진입', d: '바로 앞 거래를 손실로 끝내고 ' + Math.round(tr._revenge / 60e3) + '분 만에 다시 들어갔어요. 손실 뒤에는 잠깐 쉬고 계획을 다시 보는 게 보수적입니다.' });
    return { mistakes: m, good, addNotes, avgDown, pyramid, effLev, marginPct, r, style: styleOf(tr.holdMs) };
  }

  function grade(score) { return score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F'; }

  // ---------------- 시장 장면(거래량 급증·스퀴즈) ----------------
  function events(b, ind, opt) {
    opt = opt || {};
    const out = [];
    for (let i = Math.max(R.lookHi + 1, 21); i < b.length; i++) {
      const A = ind.atr[i - 1], vs = ind.vsma[i - 1];
      if (!fin(A) || !fin(vs) || vs <= 0) continue;
      const x = b[i], rng = x.high - x.low, up = x.close > x.open;
      if (!(x.volume >= R.volSpike * vs && rng >= R.spikeRangeAtr * A)) continue;
      let hi = -Infinity, lo = Infinity;
      for (let j = i - R.lookHi; j < i; j++) { hi = Math.max(hi, b[j].high); lo = Math.min(lo, b[j].low); }
      const prevRet = (b[i - 1].close - b[i - R.lookHi].close) / b[i - R.lookHi].close;
      const downTrend = fin(ind.ema20[i - 1]) && fin(ind.ema50[i - 1]) && ind.ema20[i - 1] < ind.ema50[i - 1];
      const upTrend = fin(ind.ema20[i - 1]) && fin(ind.ema50[i - 1]) && ind.ema20[i - 1] > ind.ema50[i - 1];
      let type;
      if (up && x.close > hi && (prevRet < 0 || downTrend)) type = 'sqUp';        // 떨어지던 중 거래량 터지며 고점 돌파 = 숏스퀴즈 의심
      else if (!up && x.close < lo && (prevRet > 0 || upTrend)) type = 'sqDown'; // 오르던 중 거래량 터지며 저점 이탈 = 롱 청산 연쇄 의심
      else if (up && x.close > hi) type = 'brkUp';
      else if (!up && x.close < lo) type = 'brkDown';
      else type = up ? 'volUp' : 'volDown';
      const fr = opt.funding ? fundingAt(opt.funding, x.time) : null;
      // 뒤 결과
      const end = Math.min(b.length - 1, i + R.fwd);
      let mx = -Infinity, mn = Infinity;
      for (let j = i + 1; j <= end; j++) { mx = Math.max(mx, b[j].high); mn = Math.min(mn, b[j].low); }
      const after = end > i ? (b[end].close - x.close) / x.close * 100 : null;
      // 되돌림: 장면 봉 시작가(출발점)까지 다시 오는지
      const lvl = up ? Math.max(hi, x.open) : Math.min(lo, x.open);
      let retest = null, retestPx = null;
      for (let j = i + 1; j < Math.min(b.length, i + 1 + R.retestBars); j++) { if (up ? b[j].low <= lvl : b[j].high >= lvl) { retest = j; retestPx = lvl; break; } }
      // 추격(장면 봉 종가에 진입) vs 되돌림 기다림(출발점에 진입) → 장면 뒤 retestBars 봉 시점 결과
      const k = Math.min(b.length - 1, i + R.retestBars);
      const dir = up ? 1 : -1;
      const chase = k > i ? dir * (b[k].close - x.close) / x.close * 100 : null;
      const wait = retest != null && k > retest ? dir * (b[k].close - retestPx) / retestPx * 100 : null;
      out.push({ i, t: x.time, type, up, px: x.close, vol: x.volume / vs, rngA: rng / A, funding: fr, after, mfe: end > i ? (dir * ((up ? mx : mn) - x.close) / x.close * 100) : null, mae: end > i ? (dir * ((up ? mn : mx) - x.close) / x.close * 100) : null, retest: retest != null, retestPx, chase, wait, done: end - i >= R.fwd });
    }
    return out;
  }
  function fundingAt(list, t) { let v = null; for (const f of list) { if (f.t <= t) v = f.rate; else break; } return v; }
  const EV_SHORT = { sqUp: '스퀴즈?', sqDown: '롱 청산?', brkUp: '돌파', brkDown: '이탈', volUp: '', volDown: '' };
  const EV_KO = { sqUp: '숏스퀴즈 의심', sqDown: '롱 강제청산 쏟아짐 의심', brkUp: '거래량 돌파(위)', brkDown: '거래량 이탈(아래)', volUp: '거래량 급증(양봉)', volDown: '거래량 급증(음봉)' };

  // 장면 통계: 종류별 횟수, 12봉 뒤 평균, 되돌림 비율, 추격 vs 기다림
  function eventStats(evs) {
    const g = {};
    for (const e of evs) {
      if (!e.done) continue;
      const s = g[e.type] || (g[e.type] = { n: 0, after: 0, retest: 0, chaseSum: 0, chaseN: 0, waitSum: 0, waitN: 0, upAfter: 0 });
      s.n++; s.after += e.after; if (e.after > 0) s.upAfter++;
      if (e.retest) s.retest++;
      if (fin(e.chase)) { s.chaseSum += e.chase; s.chaseN++; }
      if (fin(e.wait)) { s.waitSum += e.wait; s.waitN++; }
    }
    for (const k in g) { const s = g[k]; s.avgAfter = s.after / s.n; s.retestPct = s.retest / s.n * 100; s.upPct = s.upAfter / s.n * 100; s.chase = s.chaseN ? s.chaseSum / s.chaseN : null; s.wait = s.waitN ? s.waitSum / s.waitN : null; }
    return g;
  }

  // ---------------- 차트까지 보는 전체 분석 ----------------
  function full(tr, mk) {
    const L = lite(tr);
    const b = mk.bars, ind = mk.ind, d = sgn(tr.side);
    const checks = [], marks = [], lines = [];
    const out = { lite: L, checks, marks, lines, tf: mk.tf };
    const ei = Ind.idxAt(b, tr.openedAt), xi = tr.open ? b.length - 1 : Ind.idxAt(b, tr.closedAt);
    if (ei < 21 || xi < ei) { out.err = '이 거래 시각의 봉을 충분히 받지 못했어요'; return finish(out, tr); }
    const E = tr.lots.length ? tr.lots[0].px : tr.openAvg;
    const A = ind.atr[ei - 1], e20 = ind.ema20[ei - 1], e50 = ind.ema50[ei - 1], vw = ind.vwap[ei - 1], c0 = b[ei - 1].close;
    out.atr = A;
    // 1) 추세
    let trend = '횡보';
    if (fin(e20) && fin(e50)) { if (c0 > e50 && e20 > e50) trend = '상승'; else if (c0 < e50 && e20 < e50) trend = '하락'; }
    const withTrend = (trend === '상승' && d > 0) || (trend === '하락' && d < 0);
    const against = (trend === '상승' && d < 0) || (trend === '하락' && d > 0);
    checks.push({ k: 'trend', ok: withTrend ? true : against ? false : null, t: '추세 방향', d: '진입 때 추세: ' + trend + '(20·50 EMA 기준). ' + (withTrend ? '추세 쪽으로 들어갔어요.' : against ? '추세 반대쪽으로 들어갔어요(역추세). 역추세는 더 작게, 손절은 더 짧게.' : '방향이 뚜렷하지 않은 구간이었어요.') });
    if (against) L.mistakes.push({ k: 'counter', w: 10, t: '역추세 진입', d: '추세 반대 방향 진입이었어요.' });
    // 2) 추격
    const ext = fin(e20) && fin(A) && A > 0 ? d * (E - e20) / A : null;
    const imp = fin(A) && A > 0 && ei >= 4 ? d * (b[ei - 1].close - b[ei - 4].close) / A : null;
    const chased = (fin(ext) && ext > R.chaseAtr) || (fin(imp) && imp > R.impulseAtr);
    checks.push({ k: 'chase', ok: chased ? false : true, t: '추격 여부', d: fin(ext) ? '진입가가 20EMA에서 ATR ' + ext.toFixed(1) + '배 ' + (ext >= 0 ? (d > 0 ? '위' : '아래') : (d > 0 ? '아래' : '위')) + '였고, 직전 3봉 동안 ATR ' + (fin(imp) ? imp.toFixed(1) : '-') + '배 움직였어요. ' + (chased ? '이미 많이 간 뒤 따라 들어갔어요(추격). 평균선 쪽으로 되돌림을 기다리는 게 보수적입니다.' : '많이 간 뒤 따라 들어간 건 아니에요.') : '계산할 봉이 모자라요.' });
    if (chased) L.mistakes.push({ k: 'chase', w: 10, t: '추격 진입', d: '급하게 움직인 뒤 따라 들어갔어요.' });
    // 3) VWAP(짧은 봉일 때)
    if (fin(vw) && mk.ms <= 900e3) checks.push({ k: 'vwap', ok: d * (E - vw) >= 0 ? true : null, t: 'VWAP 위치', d: '진입가가 그날 VWAP(' + vw.toFixed(2) + ')보다 ' + (E >= vw ? '위' : '아래') + '. ' + (d * (E - vw) >= 0 ? '방향과 맞는 쪽이에요.' : '방향과 반대쪽이에요(롱인데 VWAP 아래 / 숏인데 위).') });
    // 4) 진입 직후 얼마나 반대로 갔나(MAE) + 기다렸다면 더 좋았을 가격
    let worst = E, wi = ei;
    for (let j = ei; j <= xi; j++) { const px = d > 0 ? b[j].low : b[j].high; if (d * (px - worst) < 0) { worst = px; wi = j; } }
    const maeA = fin(A) && A > 0 ? d * (worst - E) / A : null;
    // 진입 전 근처 받침(롱: 아래 스윙 저점·20EMA·VWAP 중 진입가에 가장 가까운 것)
    const cands = [];
    for (const k of ind.sw[d > 0 ? 'lo' : 'hi']) if (k < ei && k >= ei - 60) cands.push({ px: d > 0 ? b[k].low : b[k].high, why: '직전 스윙 ' + (d > 0 ? '저점' : '고점') });
    if (fin(e20)) cands.push({ px: e20, why: '20EMA' });
    if (fin(vw) && mk.ms <= 900e3) cands.push({ px: vw, why: 'VWAP' });
    const below = cands.filter((c) => d * (E - c.px) > 0).sort((a, c) => d * (c.px - a.px));
    const sup = below[0] || null;
    let better = null;
    if (sup && d * (worst - sup.px) <= 0) { // 실제로 그 가격까지 왔음(결과를 알고 보는 것)
      let tHit = null; for (let j = ei; j <= xi; j++) { if (d > 0 ? b[j].low <= sup.px : b[j].high >= sup.px) { tHit = b[j].time; break; } }
      better = { px: sup.px, t: tHit, why: sup.why };
      marks.push({ t: tHit, px: sup.px, kind: 'better', txt: '기다림' });
    }
    checks.push({ k: 'timing', ok: fin(maeA) ? maeA > -1 : null, t: '진입 타이밍', d: '진입 뒤 가장 반대로 간 거리: ATR ' + (fin(maeA) ? Math.abs(maeA).toFixed(1) : '-') + '배(' + fmt(worst) + '). ' + (fin(maeA) && maeA <= -1 ? '들어가자마자 많이 밀렸어요 — 진입이 일렀어요.' : '진입 뒤 크게 밀리지 않았어요.') + (better ? ' 가까운 받침(' + better.why + ' ' + fmt(better.px) + ')까지 기다렸다면 더 좋은 가격이었어요(결과를 알고 본 것).' : '') });
    // 5) 손절 거리
    if (tr.slEver && fin(tr.sl) && fin(A) && A > 0) {
      const sd = Math.abs(E - tr.sl) / A;
      checks.push({ k: 'stop', ok: sd >= R.tightAtr && sd <= R.wideAtr, t: '손절 거리', d: '손절까지 ATR ' + sd.toFixed(1) + '배. ' + (sd < R.tightAtr ? '너무 가까워 보통 흔들림에도 걸려요.' : sd > R.wideAtr ? '너무 멀어요 — 크기를 줄이거나 가까운 구조 아래로.' : '적당해요(ATR 0.5~4배).') });
      lines.push({ px: tr.sl, color: '#ff5a5a', title: '손절' });
    } else checks.push({ k: 'stop', ok: false, t: '손절', d: '손절이 없었어요. 보수적인 기준: 직전 스윙 ' + (d > 0 ? '저점 아래' : '고점 위') + ' 또는 ATR 2배 거리.' });
    // 6) 크기(1% 규칙)
    const stopDist = tr.slEver && fin(tr.sl) ? Math.abs(E - tr.sl) : (fin(A) ? R.stopAtr * A : null);
    if (fin(stopDist) && stopDist > 0 && fin(tr.eq0) && tr.eq0 > 0) {
      const riskUsd = tr.maxQty * stopDist * tr.mult;
      const riskPct = riskUsd / tr.eq0 * 100;
      let rec = tr.eq0 * R.riskPct / 100 / (stopDist * tr.mult);
      rec = tr.app === 'nq' ? Math.floor(rec) : (() => { const st = STEP[tr.coin] || 1e-4; return +(Math.floor(rec / st + 1e-9) * st).toFixed(4); })();
      out.size = { riskPct, rec, stopDist, assumed: !(tr.slEver && fin(tr.sl)) };
      checks.push({ k: 'size', ok: riskPct <= R.riskMax, t: '시작 크기', d: '손절 거리 ' + fmt(stopDist) + (out.size.assumed ? '(ATR 2배로 가정)' : '') + ' 기준, 이 크기는 계좌의 ' + riskPct.toFixed(1) + '%를 걸었어요. ' + (rec > 0 ? '1% 규칙이면 ' + (tr.app === 'nq' ? rec + '계약' : rec + ' ' + (tr.coin || 'BTC')) + '(실제 ' + tr.maxQty + ').' : '1% 규칙으로는 ' + (tr.app === 'nq' ? tr.inst + ' 1계약' : '최소 수량') + '도 커요(1개만 해도 계좌의 ' + (riskPct / tr.maxQty).toFixed(1) + '%). 손절을 가까운 구조로 줄이거나 더 작은 상품(MNQ)·더 큰 계좌로.') });
      if (riskPct > R.riskMax && !L.mistakes.some((x) => x.k === 'lev')) L.mistakes.push({ k: 'size', w: riskPct > 5 ? 25 : 15, t: '한 번에 건 돈이 큼(계좌의 ' + riskPct.toFixed(1) + '%)', d: '손절 기준 위험이 계좌의 2%를 넘었어요.' });
    }
    // 7) 추가 진입 후보(결과를 알고 본 것): 유리하게 ATR 0.5배씩 갈 때(터틀), 이익 중 20EMA 눌림
    const adds = [];
    if (fin(A) && A > 0) {
      for (let n = 1; n <= R.pyramidMax; n++) {
        const lvl = E + d * R.pyramidN * n * A;
        for (let j = ei; j <= xi; j++) { if (d > 0 ? b[j].high >= lvl : b[j].low <= lvl) { adds.push({ t: b[j].time, px: lvl, why: '처음 진입가에서 유리하게 ATR ' + (R.pyramidN * n) + '배(터틀식 불타기)' }); break; } }
      }
      for (let j = ei + 2; j <= xi && adds.length < R.pyramidMax + 2; j++) {
        const e = ind.ema20[j], e5 = ind.ema50[j];
        if (!fin(e) || !fin(e5)) continue;
        const inTrend = d > 0 ? e > e5 : e < e5;
        const touched = d > 0 ? b[j].low <= e && b[j].close > e : b[j].high >= e && b[j].close < e;
        const inProfit = d * (b[j].close - E) >= A;
        if (inTrend && touched && inProfit) { adds.push({ t: b[j].time, px: e, why: '이익 중 20EMA 눌림 뒤 다시 추세 쪽 마감' }); j += 5; }
      }
    }
    out.adds = adds;
    for (const a of adds.slice(0, 5)) marks.push({ t: a.t, px: a.px, kind: 'add', txt: '추가' });
    checks.push({ k: 'adds', ok: L.avgDown ? false : L.pyramid ? true : null, t: '추가 진입', d: (L.addNotes.length ? L.addNotes.map((x) => x.txt).join(' · ') + '. ' : '추가 진입 없음. ') + (adds.length ? '보수적으로 더할 수 있었던 곳 ' + adds.length + '군데(차트의 하늘색 표시) — 이익 중에만, 처음보다 작게.' : '이익 중에 더할 만한 자리는 없었어요.') });
    // 8) 거래 중 시장 장면
    const evs = events(b, ind, { funding: mk.funding }).filter((e) => e.i >= ei - 3 && e.i <= xi);
    out.events = evs;
    for (const e of evs.slice(0, 6)) marks.push({ t: e.t, px: e.px, kind: e.type, txt: EV_SHORT[e.type] });
    const hurt = evs.filter((e) => (e.up ? 1 : -1) !== d && (e.type === 'sqUp' || e.type === 'sqDown' || e.type.startsWith('brk')));
    if (evs.length) checks.push({ k: 'events', ok: hurt.length ? false : null, t: '거래 중 급변 장면', d: evs.slice(0, 4).map((e) => EV_KO[e.type] + '(' + time(e.t) + ', 거래량 평소의 ' + e.vol.toFixed(1) + '배)').join(' · ') + (evs.length > 4 ? ' 외 ' + (evs.length - 4) + '번' : '') + (hurt.length ? '. 내 방향 반대로 터진 장면이 있었어요 — 이런 봉이 나오면 버티기보다 줄이는 게 보수적입니다.' : '') });
    // 9) 강제청산 원인 / 강제청산 위험
    if (tr.liq || tr.open) {
      const causes = [];
      if (!tr.slEver) causes.push('손절이 없어서 손실이 멈출 곳이 없었어요');
      if (tr.app === 'btc' && tr.mode === 'isolated' && tr.lev >= R.levWarn.btc) causes.push('격리 ' + tr.lev + '배 — 약 ' + (100 / tr.lev).toFixed(1) + '%만 반대로 가도 이 포지션 증거금이 0원');
      else if (fin(L.effLev) && L.effLev >= R.levWarn[tr.app]) causes.push('포지션이 계좌의 ' + L.effLev.toFixed(1) + '배 — ' + (100 / L.effLev).toFixed(1) + '%만 반대로 가도 0원');
      if (L.avgDown) causes.push('손실 중 추가(물타기) ' + L.avgDown + '번으로 크기가 커짐');
      if (fin(tr.liq0) && fin(A) && A > 0) {
        const dist = Math.abs(E - tr.liq0), dp = dist / E * 100;
        const dr = mk.dayRange; // 진입 전 20일 하루 평균 폭(%), 실제 일봉으로 계산
        causes.push('진입 때 강제청산가까지 ' + fmt(dist) + '(' + dp.toFixed(1) + '%, ' + mk.tf + '봉 ATR의 ' + (dist / A).toFixed(1) + '배)' + (fin(dr) ? ' — 진입 전 20일 하루 고가~저가 폭(가운데 값)은 ' + dr.toFixed(1) + '%' + (dp < dr ? '라 하루 흔들림 안에 들어오는 거리' : '') : ''));
        lines.push({ px: tr.liq0, color: '#FF8A00', title: '진입 때 강제청산가' });
      }
      if (hurt.length) causes.push('거래 중 반대 방향으로 거래량 터진 장면(' + EV_KO[hurt[0].type] + ')');
      // 손절했다면
      if (fin(stopDist) && fin(tr.eq0)) {
        const sp = E - d * stopDist;
        let hit = null; for (let j = ei; j <= xi; j++) { if (d > 0 ? b[j].low <= sp : b[j].high >= sp) { hit = b[j].time; break; } }
        if (hit) { causes.push('ATR 2배 손절(' + fmt(sp) + ')이었다면 ' + time(hit) + '에 약 −' + (tr.lots[0].qty * stopDist * tr.mult).toFixed(2) + ' 손실로 끝났어요'); marks.push({ t: hit, px: sp, kind: 'stop', txt: '손절' }); }
      }
      out.liqCauses = causes;
      if (tr.liq) checks.push({ k: 'liq', ok: false, t: '강제청산된 이유', d: causes.join(' · ') || '원인을 찾을 기록이 부족해요' });
      else if (causes.length) checks.push({ k: 'liq', ok: null, t: '지금 강제청산 위험', d: causes.join(' · ') });
    }
    // 10) 익절 효율
    if (!tr.open && fin(tr.mfe) && tr.mfe > 0 && tr.net > 0) checks.push({ k: 'exit', ok: tr.net >= tr.mfe * R.capture, t: '익절 효율', d: '가장 좋았을 때 +' + tr.mfe.toFixed(2) + ', 실제 ' + tr.net.toFixed(2) + ' (' + (tr.net / tr.mfe * 100).toFixed(0) + '%를 가져감).' });
    // 실제 체결 표시
    for (const l of tr.lots) marks.push({ t: l.t, px: l.px, kind: d > 0 ? 'buy' : 'sell', txt: (d > 0 ? '매수 ' : '매도 ') + fmt(l.px) });
    for (const x of tr.exits) marks.push({ t: x.t, px: x.px, kind: /강제/.test(x.act || '') ? 'liq' : d > 0 ? 'sell' : 'buy', txt: (/강제/.test(x.act || '') ? '청산 ' : '정리 ') + fmt(x.px) });
    return finish(out, tr);
  }
  function finish(out, tr) {
    const m = out.lite.mistakes;
    const seen = new Set(); const uniq = [];
    for (const x of m) if (!seen.has(x.k)) { seen.add(x.k); uniq.push(x); }
    out.lite.mistakes = uniq;
    out.score = Math.max(0, 100 - uniq.reduce((a, x) => a + x.w, 0));
    out.grade = grade(out.score);
    return out;
  }
  function liteGrade(tr) { const L = lite(tr); return finish({ lite: L }, tr); }

  // ---------------- 전체 통계 ----------------
  // 손실 뒤 바로 재진입 표시(같은 앱·같은 계좌 안에서)
  function markRevenge(trades) {
    const g = {};
    for (const t of trades) (g[t.app + t.acct] = g[t.app + t.acct] || []).push(t);
    for (const k in g) {
      const a = g[k].slice().sort((x, y) => x.openedAt - y.openedAt);
      for (let i = 0; i < a.length; i++) {
        a[i]._revenge = null;
        for (let j = i - 1; j >= 0; j--) {
          const p = a[j];
          if (p.open || p.closedAt > a[i].openedAt) continue;
          const gap = a[i].openedAt - p.closedAt;
          if (p.net < 0 && gap <= R.revengeMs) a[i]._revenge = Math.max(gap, 60e3);
          break;
        }
      }
    }
  }
  function summary(trades, getRes) {
    const closed = trades.filter((t) => !t.open).sort((a, b) => a.closedAt - b.closedAt);
    const s = { n: closed.length, open: trades.length - closed.length };
    if (!closed.length) return s;
    const wins = closed.filter((t) => t.net > 0), loss = closed.filter((t) => t.net <= 0);
    const sum = (a) => a.reduce((x, t) => x + t.net, 0);
    s.win = wins.length; s.winRate = wins.length / closed.length * 100;
    s.avgWin = wins.length ? sum(wins) / wins.length : 0; s.avgLoss = loss.length ? sum(loss) / loss.length : 0;
    s.payoff = s.avgLoss ? s.avgWin / Math.abs(s.avgLoss) : null;
    s.total = sum(closed); s.exp = s.total / closed.length;
    s.pf = loss.length && sum(loss) !== 0 ? sum(wins) / Math.abs(sum(loss)) : null;
    s.fees = closed.reduce((a, t) => a + t.fees, 0);
    s.liq = closed.filter((t) => t.liq).length;
    // 계좌 대비 %
    const pct = closed.filter((t) => fin(t.eq0) && t.eq0 > 0).map((t) => t.net / t.eq0 * 100);
    s.expPct = pct.length ? pct.reduce((a, x) => a + x, 0) / pct.length : null;
    // 손익 곡선·최대 낙폭·연속 손실
    let eq = 0, peak = 0, mdd = 0, streak = 0, maxStreak = 0;
    s.curve = closed.map((t) => { eq += t.net; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq - peak); streak = t.net <= 0 ? streak + 1 : 0; maxStreak = Math.max(maxStreak, streak); return { t: t.closedAt, v: eq }; });
    s.mdd = mdd; s.maxStreak = maxStreak;
    // 스타일별
    s.styles = {};
    for (const t of closed) {
      const k = styleOf(t.holdMs), g = s.styles[k] || (s.styles[k] = { n: 0, win: 0, total: 0, fees: 0 });
      g.n++; if (t.net > 0) g.win++; g.total += t.net; g.fees += t.fees;
    }
    for (const k in s.styles) { const g = s.styles[k]; g.winRate = g.win / g.n * 100; g.exp = g.total / g.n; }
    const ok = Object.entries(s.styles).filter(([, g]) => g.n >= 5).sort((a, b) => b[1].exp - a[1].exp);
    s.bestStyle = ok.length ? ok[0][0] : null;
    // 실수별 횟수·평균 손익(실수 있을 때 vs 없을 때)
    const mk = {};
    for (const t of closed) {
      const r = getRes(t);
      const ks = new Set(r.lite.mistakes.map((x) => x.k));
      for (const x of r.lite.mistakes) { const g = mk[x.k] || (mk[x.k] = { t: x.t.replace(/\(.*\)/, '').replace(/ \d+번/, ''), n: 0, net: 0 }); g.n++; g.net += t.net; }
      t._ks = ks;
    }
    for (const k in mk) { const g = mk[k]; g.avg = g.net / g.n; const others = closed.filter((t) => !t._ks.has(k)); g.avgWithout = others.length ? sum(others) / others.length : null; }
    s.mistakes = Object.entries(mk).map(([k, g]) => Object.assign({ k }, g)).sort((a, b) => a.net - b.net);
    s.clean = closed.filter((t) => !t._ks.size).length;
    // 이긴 거래·진 거래 보유 시간
    const avgHold = (a) => (a.length ? a.reduce((x, t) => x + t.holdMs, 0) / a.length : null);
    s.holdWin = avgHold(wins); s.holdLoss = avgHold(loss);
    // R 배수(손절 정한 거래만)
    const rs = closed.map((t) => getRes(t).lite.r).filter(fin);
    s.rN = rs.length; s.avgR = rs.length ? rs.reduce((a, x) => a + x, 0) / rs.length : null;
    // 하루 손실 한도(계좌 2%)를 넘긴 날
    const days = {};
    for (const t of closed) { const k = new Date(t.closedAt).toDateString(); const g = days[k] || (days[k] = { net: 0, eq: t.eq0 }); g.net += t.net; }
    s.badDays = Object.values(days).filter((g) => fin(g.eq) && g.eq > 0 && g.net < -g.eq * R.dayLossPct / 100).length;
    s.days = Object.keys(days).length;
    // 방향별
    s.sides = {};
    for (const t of closed) { const g = s.sides[t.side] || (s.sides[t.side] = { n: 0, win: 0, total: 0 }); g.n++; if (t.net > 0) g.win++; g.total += t.net; }
    return s;
  }

  // 지금 계좌·지금 변동성으로 권장 시작 크기
  function sizing(app, equity, atr, mult, price, lev) {
    if (!(equity > 0 && atr > 0)) return null;
    const stop = R.stopAtr * atr;
    const risk = equity * R.riskPct / 100;
    const out = { risk, stop, riskMax: equity * R.riskMax / 100 };
    if (app === 'nq') { out.nq = Math.floor(risk / (stop * 20)); out.mnq = Math.floor(risk / (stop * 2)); out.mnqMax = Math.floor(out.riskMax / (stop * 2)); }
    else { out.btc = Math.floor(risk / stop * 1e4) / 1e4; out.notionalX = out.btc * price / equity; out.marginPct = lev ? out.btc * price / lev / equity * 100 : null; }
    return out;
  }

  // 코인 최소 수량(OKX 공개 계약 정보, 코인 선물 모의투자와 같은 값)
  const STEP = { BTC: 1e-4, ETH: 1e-3, SOL: 0.01, XRP: 1 };
  const fmt = (x) => (fin(x) ? (Math.abs(x) >= 1000 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : x.toFixed(2)) : '-');
  const time = (t) => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  return { R, markRevenge, lite, liteGrade, full, events, eventStats, summary, sizing, styleOf, STYLE_KO, EV_KO, EV_SHORT, grade };
})();
if (typeof module !== 'undefined') module.exports = Analyze;
