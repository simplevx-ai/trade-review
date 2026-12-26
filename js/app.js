// 매매 복기 화면
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const LW = window.LightweightCharts;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fin = (x) => typeof x === 'number' && isFinite(x);
  const PK = 'tradereview-pref-v1';
  const P = Object.assign({ app: 'nq', acct: 'live', tab: 'sum', mApp: 'nq', mRange: '15m:672' }, (() => { try { return JSON.parse(localStorage.getItem(PK) || '{}'); } catch (e) { return {}; } })());
  if (P.app !== 'nq' && P.app !== 'btc') P.app = 'nq'; // v0.2.0: '두 앱 모두' 없앰 — 시장별로 따로 봄
  // v0.3.0: 코인은 종목별로도 나눠 봄(전체·BTC·ETH·SOL·XRP)
  const COINS = ['BTC', 'ETH', 'SOL', 'XRP'];
  const COINN = { BTC: '비트코인', ETH: '이더리움', SOL: '솔라나', XRP: '리플' };
  const QD = { BTC: 4, ETH: 3, SOL: 2, XRP: 0 }; // 수량 소수 자리(OKX 최소 수량 0.0001·0.001·0.01·1)
  if (P.coin !== 'all' && !COINS.includes(P.coin)) P.coin = 'all';
  const mc = () => (P.coin === 'all' ? 'BTC' : P.coin); // 시세가 하나만 필요한 화면(변동성·시장 장면)에서 쓰는 코인
  const fk = (a) => (a === 'nq' ? 'nq' : 'btc:' + mc()); // 시세 받을 시장 이름
  const mktName = (a) => (a === 'nq' ? '나스닥 선물' : P.coin === 'all' ? '코인 선물' : COINN[P.coin] + ' 선물');
  const cname = (t) => (t.app === 'nq' ? APPN.nq : COINN[t.coin] || '코인');
  const saveP = () => { try { localStorage.setItem(PK, JSON.stringify(P)); } catch (e) {} };

  // ---------- 숫자 꾸미기 ----------
  const money = (x, app) => (fin(x) ? (x < 0 ? '−' : '') + (app === 'btc' ? '' : '$') + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 2 }) + (app === 'btc' ? ' USDT' : '') : '-');
  const sm = (x, app) => (fin(x) ? '<span class="' + (x > 0 ? 'pos' : x < 0 ? 'neg' : '') + '">' + (x > 0 ? '+' : '') + money(x, app) + '</span>' : '-');
  const px = (x) => (fin(x) ? (Math.abs(x) >= 1000 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : x.toFixed(2)) : '-');
  const pct = (x, d) => (fin(x) ? x.toFixed(d == null ? 1 : d) + '%' : '-');
  const dt = (t) => { if (!t) return '-'; const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const dur = (ms) => { if (!fin(ms)) return '-'; const m = Math.round(ms / 60e3); if (m < 60) return m + '분'; const h = m / 60; if (h < 48) return h.toFixed(h < 10 ? 1 : 0) + '시간'; return (h / 24).toFixed(1) + '일'; };
  const APPN = { nq: '나스닥', btc: '코인' };
  const MKT = { nq: '나스닥 선물', btc: '코인 선물' };
  // 나스닥 월물: 들어간 때의 주력 월물(만기 주 월요일에 다음 월물로 넘어감, 나스닥 앱과 같은 계산)
  const monOf = (t) => (window.Months ? Months.at(t).front : null);
  function monTag(t) {
    if (t.app !== 'nq') return '';
    const c = monOf(t.openedAt); if (!c) return '';
    const end = t.open ? Date.now() : t.closedAt, c2 = monOf(end);
    let s = '<span class="tag mon" title="' + c.name + ' · 만기 ' + c.expDay + ' · 롤오버 ' + c.rollDay + '">' + c.code + ' ' + c.short + '</span>';
    if (c2 && c2.code !== c.code) s += '<span class="tag wrn" title="보유 중에 ' + c.rollDay + ' 롤오버가 지나갔어요. 실제 시장이면 ' + c2.code + '로 넘겨야 해요">롤오버 넘김 → ' + c2.code + '</span>';
    return s;
  }
  const unit = (t) => (t.app === 'nq' ? t.inst + ' ' + t.maxQty + '계약' : (+t.maxQty).toFixed(QD[t.coin] != null ? QD[t.coin] : 4) + ' ' + (t.coin || 'BTC'));
  function toast(title, msg, kind) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = '<b>' + esc(title) + '</b>' + (msg ? '<div class="mut sm">' + esc(msg) + '</div>' : '');
    $('toasts').prepend(el);
    setTimeout(() => el.remove(), 4000);
  }

  // 표 칸 이름을 각 칸에 붙여 둠(폰에서 카드처럼 보일 때 씀)
  function labelTables(root) {
    (root || document).querySelectorAll('table.t.stack').forEach((tb) => {
      const hs = [...tb.querySelectorAll('thead th')].map((th) => th.textContent.trim());
      tb.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => { if (!td.hasAttribute('data-l')) td.setAttribute('data-l', hs[i] || ''); }));
    });
  }

  // ---------- 데이터 ----------
  let D = { trades: [], info: {} }, LITE = new Map();
  const FULL = new Map();
  function refresh() {
    D = Data.load({ app: P.app, acct: P.acct, coin: P.app === 'btc' ? P.coin : null });
    drawCoins();
    Analyze.markRevenge(D.trades);
    LITE = new Map(D.trades.map((t) => [t.key, Analyze.liteGrade(t)]));
    render();
  }
  const resOf = (t) => FULL.get(t.key) || LITE.get(t.key);

  // ---------- 탭 ----------
  function show(tab) {
    P.tab = tab; saveP();
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    for (const v of ['sum', 'list', 'detail', 'cope', 'mkt', 'rules', 'set']) $('v-' + v).classList.toggle('hide', v !== tab);
    window.scrollTo(0, 0);
    render();
  }
  $('tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.t); };
  $('fAcct').value = P.acct;
  function setApp(a) {
    P.app = a; saveP();
    document.body.classList.toggle('a-btc', a === 'btc'); document.body.classList.toggle('a-nq', a === 'nq');
    document.querySelectorAll('#mktSw button').forEach((b) => { const on = b.dataset.a === a; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $('coinSw').classList.toggle('hide', a !== 'btc');
    setMName(); mSeq++; // 받는 중이던 옛 시장 장면은 버림
    $('mOut').innerHTML = ''; if (mChart) { try { mChart.remove(); } catch (e) {} mChart = null; } $('mChart').innerHTML = '';
  }
  function setMName() { $('mName').textContent = P.app === 'nq' ? '나스닥100 선물 (XYZ100 시세)' : COINN[mc()] + ' 선물 (OKX ' + mc() + '-USDT)' + (P.coin === 'all' ? ' · 코인을 고르면 그 시세' : ''); }
  // 코인 종목 버튼: 전체 · BTC · ETH · SOL · XRP (괄호 = 거래 수)
  function drawCoins() {
    const el = $('coinSw'); if (!el) return;
    const n = (D.info.btc && D.info.btc.coins) || {};
    const tot = COINS.reduce((s, c) => s + (n[c] || 0), 0);
    el.innerHTML = '<span class="mut sm">코인</span>' + ['all'].concat(COINS).map((c) => '<button data-c="' + c + '" role="tab" aria-selected="' + (P.coin === c) + '" class="' + (P.coin === c ? 'on' : '') + '">' + (c === 'all' ? '전체' : c) + ' <small>' + (c === 'all' ? tot : n[c] || 0) + '</small></button>').join('');
  }
  $('coinSw').onclick = (e) => {
    const b = e.target.closest('button'); if (!b || b.dataset.c === P.coin) return;
    P.coin = b.dataset.c; saveP(); setMName(); mSeq++;
    $('mOut').innerHTML = ''; if (mChart) { try { mChart.remove(); } catch (e2) {} mChart = null; } $('mChart').innerHTML = '';
    refresh();
  };
  $('mktSw').onclick = (e) => { const b = e.target.closest('button'); if (b && b.dataset.a !== P.app) { setApp(b.dataset.a); FULL.clear(); refresh(); } };
  document.addEventListener('click', (e) => { if (e.target.closest('[data-again]')) render(); }); // '다시 받기' 단추
  $('fAcct').onchange = () => { P.acct = $('fAcct').value; saveP(); refresh(); };
  function render() {
    if (P.tab === 'sum') renderSum();
    else if (P.tab === 'list') renderList();
    else if (P.tab === 'rules') renderRules();
    else if (P.tab === 'set') renderSet();
    else if (P.tab === 'cope') renderCope();
    else if (P.tab === 'mkt') { $('mRange').value = P.mRange; }
  }

  // ---------- 차트 도우미 ----------
  const TZ = -new Date().getTimezoneOffset() * 60;
  const toT = (ms) => Math.floor(ms / 1000) + TZ;
  const MK = {
    buy: { c: '#FFD60A', s: 'arrowUp', p: 'belowBar' }, sell: { c: '#FF4FD8', s: 'arrowDown', p: 'aboveBar' }, liq: { c: '#FF8A00', s: 'square', p: 'aboveBar' },
    add: { c: '#3DD6F5', s: 'circle', p: 'belowBar' }, better: { c: '#ffffff', s: 'circle', p: 'belowBar' }, stop: { c: '#ff5a5a', s: 'square', p: 'belowBar' },
    sqUp: { c: '#B06CFF', s: 'arrowUp', p: 'belowBar' }, sqDown: { c: '#B06CFF', s: 'arrowDown', p: 'aboveBar' },
    brkUp: { c: '#9aa0a6', s: 'arrowUp', p: 'belowBar' }, brkDown: { c: '#9aa0a6', s: 'arrowDown', p: 'aboveBar' }, volUp: { c: '#6b7280', s: 'circle', p: 'belowBar' }, volDown: { c: '#6b7280', s: 'circle', p: 'aboveBar' },
  };
  function makeChart(el, bars, ind, marks, lines, ms) {
    el.innerHTML = '';
    if (!LW) { el.innerHTML = '<p class="mut" style="padding:12px">차트 프로그램을 받지 못했어요(인터넷 확인). <button type="button" onclick="location.reload()" style="min-height:44px;padding:0 14px">다시 불러오기</button></p>'; return null; }
    const ch = LW.createChart(el, {
      autoSize: true, layout: { background: { color: '#000' }, textColor: '#a3a3a3', fontSize: 11 },
      grid: { vertLines: { color: '#111' }, horzLines: { color: '#111' } }, rightPriceScale: { borderColor: '#262626' },
      timeScale: { borderColor: '#262626', timeVisible: true, secondsVisible: false }, crosshair: { mode: 0 },
    });
    const cs = ch.addSeries(LW.CandlestickSeries, { upColor: '#25a750', downColor: '#ca3f64', borderVisible: false, wickUpColor: '#25a750', wickDownColor: '#ca3f64', priceLineVisible: false });
    cs.setData(bars.map((b) => ({ time: toT(b.time), open: b.open, high: b.high, low: b.low, close: b.close })));
    const vs = ch.addSeries(LW.HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'v', priceLineVisible: false, lastValueVisible: false });
    ch.priceScale('v').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    vs.setData(bars.map((b, i) => ({ time: toT(b.time), value: b.volume, color: ind && fin(ind.vsma[i - 1]) && b.volume >= 3 * ind.vsma[i - 1] ? '#B06CFF' : b.close >= b.open ? 'rgba(37,167,80,.35)' : 'rgba(202,63,100,.35)' })));
    if (ind) {
      const line = (arr, color, w) => { const s = ch.addSeries(LW.LineSeries, { color, lineWidth: w || 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); s.setData(bars.map((b, i) => (fin(arr[i]) ? { time: toT(b.time), value: arr[i] } : { time: toT(b.time) }))); };
      line(ind.ema20, '#e8b04a'); line(ind.ema50, '#5aa0ff');
      if (ms <= 900e3) line(ind.vwap, 'rgba(255,255,255,.45)');
    }
    for (const l of lines || []) cs.createPriceLine({ price: l.px, color: l.color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: l.title });
    if (marks && marks.length && LW.createSeriesMarkers) {
      const first = bars.length ? bars[0].time : 0;
      const ms2 = marks.filter((m) => m.t && m.t >= first).map((m) => { const k = MK[m.kind] || MK.volUp; return { time: toT(Math.floor(m.t / ms) * ms), position: k.p, color: k.c, shape: k.s, text: m.txt || '', size: 1.4 }; }).sort((a, b) => a.time - b.time);
      LW.createSeriesMarkers(cs, ms2);
    }
    return ch;
  }
  const LEGEND = '<div class="legend"><span><i style="background:#FFD60A"></i>매수</span><span><i style="background:#FF4FD8"></i>매도·정리</span><span><i style="background:#FF8A00"></i>강제청산</span><span><i style="background:#3DD6F5"></i>추가 후보</span><span><i style="background:#fff"></i>기다렸다면</span><span><i style="background:#ff5a5a"></i>손절했다면</span><span><i style="background:#B06CFF"></i>스퀴즈·거래량 3배</span><span><i style="background:#e8b04a"></i>20EMA</span><span><i style="background:#5aa0ff"></i>50EMA</span><span><i style="background:rgba(255,255,255,.6)"></i>VWAP</span></div>';

  // ---------- 요약 ----------
  let sumChart = null;
  function renderSum() {
    const el = $('v-sum');
    const T = D.trades;
    const hasAny = Object.values(D.info).some((i) => i.has);
    if (!hasAny) { el.innerHTML = noData(); return; }
    const S = Analyze.summary(T, resOf);
    const unitApp = P.app;
    let h = '<h2>' + mktName(P.app) + ' 한눈에</h2>';
    h += '<p class="mut sm">' + (D.info[P.app] && D.info[P.app].has ? D.info[P.app].from + ' 기록' : '기록 없음') + ' · 금액 단위 ' + (P.app === 'nq' ? '달러($)' : 'USDT') + ' · 다른 시장은 위의 시장 버튼으로 바꿔 보세요' + (P.app === 'btc' ? ' · 코인은 종목 버튼으로 나눠 봐요' : '') + '</p>';
    if (!S.n) { h += '<div class="box">아직 끝난 거래가 없어요. ' + (S.open ? '진행 중인 포지션 ' + S.open + '개는 거래 탭에서 볼 수 있어요.' : '') + '</div>'; el.innerHTML = h + sizingBox(); fillSizing(); return; }
    h += '<div class="cards">' + [
      ['끝난 거래', S.n + '번' + (S.open ? ' (+진행 ' + S.open + ')' : '')], ['승률', pct(S.winRate, 0)], ['기대값(1번 평균)', sm(S.exp, unitApp)],
      ['손익비(평균 이익÷손실)', fin(S.payoff) ? S.payoff.toFixed(2) : '-'], ['총 손익', sm(S.total, unitApp)], ['최대 낙폭', sm(S.mdd, unitApp)],
      ['강제청산', S.liq + '번'], ['최대 연속 손실', S.maxStreak + '번'], ['평균 R', fin(S.avgR) ? S.avgR.toFixed(2) + 'R (' + S.rN + '번)' : '손절 정한 거래 없음'],
      ['수수료 합계', money(S.fees, unitApp)], ['계좌 대비 1번 평균', fin(S.expPct) ? pct(S.expPct, 2) : '-'], ['하루 2% 넘게 잃은 날', S.badDays + '일 / ' + S.days + '일'],
    ].map(([k, v]) => '<div class="card"><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</div>';
    h += '<h2>손익 흐름</h2><div id="sumChart" class="chart" style="height:220px"></div>';
    // 가장 비싼 실수
    h += '<h2>가장 비싼 실수</h2>';
    if (S.mistakes.length) {
      const worst = Math.max(...S.mistakes.map((m) => Math.abs(Math.min(0, m.net))), 1);
      h += '<div class="tscroll"><table class="t stack"><thead><tr><th>실수</th><th class="n">횟수</th><th class="n">그 거래들 손익 합</th><th class="n">1번 평균</th><th class="n">실수 없는 거래 평균</th><th style="width:22%"></th></tr></thead><tbody>' +
        S.mistakes.map((m) => '<tr><td>' + esc(m.t) + '</td><td class="n">' + m.n + '</td><td class="n">' + sm(m.net, unitApp) + '</td><td class="n">' + sm(m.avg, unitApp) + '</td><td class="n">' + sm(m.avgWithout, unitApp) + '</td><td><div class="bar"><i style="width:' + (Math.abs(Math.min(0, m.net)) / worst * 100).toFixed(0) + '%"></i></div></td></tr>').join('') + '</tbody></table></div>';
      h += '<p class="mut sm">실수 없이 한 거래: ' + S.clean + '번. 위에서부터 고치면 손실이 가장 많이 줄어요.</p>';
    } else h += '<div class="box">찾은 실수가 없어요.</div>';
    // 보유 방식
    h += '<h2>나에게 맞는 보유 방식</h2><div class="tscroll"><table class="t stack"><thead><tr><th>방식</th><th class="n">횟수</th><th class="n">승률</th><th class="n">1번 평균</th><th class="n">합계</th><th class="n">수수료</th></tr></thead><tbody>' +
      ['scalp', 'day', 'swing'].map((k) => { const g = S.styles[k]; return '<tr><td>' + Analyze.STYLE_KO[k] + '</td>' + (g ? '<td class="n">' + g.n + '</td><td class="n">' + pct(g.winRate, 0) + '</td><td class="n">' + sm(g.exp, unitApp) + '</td><td class="n">' + sm(g.total, unitApp) + '</td><td class="n">' + money(g.fees, unitApp) + '</td>' : '<td class="n">0</td><td></td><td></td><td></td><td></td>') + '</tr>'; }).join('') + '</tbody></table></div>';
    h += '<div class="box">' + styleAdvice(S) + '</div>';
    // 방향
    h += '<h3>방향별</h3><p>' + ['long', 'short'].map((k) => { const g = S.sides[k]; return (k === 'long' ? '롱' : '숏') + ': ' + (g ? g.n + '번 · 승률 ' + pct(g.win / g.n * 100, 0) + ' · 합계 ' + sm(g.total, unitApp) : '없음'); }).join(' &nbsp;|&nbsp; ') + '</p>';
    if (P.app === 'nq') h += monthBox(T);
    // 시작 크기
    h += sizingBox();
    // 오늘 지킬 규칙
    h += '<h2>다음 거래 전에 확인할 5가지</h2><div class="box"><ul class="plain">' +
      '<li>손절 가격을 먼저 정했나? (없으면 들어가지 않기)</li>' +
      '<li>손절에 걸리면 계좌의 1%(많아도 2%) 이하만 잃는 크기인가?</li>' +
      '<li>추세(20·50EMA) 쪽인가? 반대면 더 작게.</li>' +
      '<li>방금 크게 움직인 봉을 따라가는 건 아닌가? 되돌림을 기다렸나?</li>' +
      '<li>오늘 이미 계좌 2%를 잃었거나 3번 연속 졌다면 오늘은 쉬기.</li></ul></div>';
    el.innerHTML = h;
    labelTables(el);
    // 손익 곡선
    if (sumChart) { try { sumChart.remove(); } catch (e) {} sumChart = null; }
    if (LW && S.curve && S.curve.length) {
      sumChart = LW.createChart($('sumChart'), { autoSize: true, layout: { background: { color: '#000' }, textColor: '#a3a3a3', fontSize: 11 }, grid: { vertLines: { color: '#111' }, horzLines: { color: '#111' } }, timeScale: { timeVisible: true } });
      const s = sumChart.addSeries(LW.BaselineSeries, { baseValue: { type: 'price', price: 0 }, topLineColor: '#3ccf7a', bottomLineColor: '#ff6b81', topFillColor1: 'rgba(60,207,122,.25)', topFillColor2: 'rgba(60,207,122,.02)', bottomFillColor1: 'rgba(255,107,129,.02)', bottomFillColor2: 'rgba(255,107,129,.25)' });
      let last = 0;
      s.setData(S.curve.map((p) => { let t = toT(p.t); if (t <= last) t = last + 1; last = t; return { time: t, value: p.v }; }));
      sumChart.timeScale().fitContent();
    }
    fillSizing();
  }
  function styleAdvice(S) {
    let t = '';
    if (S.bestStyle && S.styles[S.bestStyle].exp > 0) { const g = S.styles[S.bestStyle]; t += '<p>내 기록에서 1번 평균이 가장 좋은 방식: <b>' + Analyze.STYLE_KO[S.bestStyle] + '</b> (' + g.n + '번, 평균 ' + sm(g.exp, P.app === 'btc' ? 'btc' : 'nq') + ').</p>'; }
    else if (S.bestStyle) t += '<p><b class="wrn">지금은 어느 방식도 1번 평균이 플러스가 아니에요.</b> 방식을 바꾸기보다 먼저 위의 "가장 비싼 실수"(크기·손절)를 고치는 게 순서예요.</p>';
    else t += '<p>방식마다 거래가 5번 넘게 쌓여야 비교할 수 있어요. 지금은 참고만 하세요.</p>';
    if (fin(S.holdWin) && fin(S.holdLoss)) t += '<p>이긴 거래 평균 보유 ' + dur(S.holdWin) + ', 진 거래 평균 보유 ' + dur(S.holdLoss) + '. ' + (S.holdLoss > S.holdWin * 1.3 ? '<b class="wrn">진 거래를 더 오래 들고 있어요 — "이익은 빨리 자르고 손실은 버티는" 습관 신호.</b>' : '진 거래를 더 오래 끌지는 않았어요.') + '</p>';
    t += '<p class="mut sm">연구 결과: 대만 단타 개인의 1% 미만만 꾸준히 이익(Barber 외 2014), 브라질 선물 단타를 300일 넘게 한 사람의 97%가 손실(Chague 외 2019). 거래가 잦을수록 수수료가 이익을 깎아서, 추세 쪽 스윙이 단타·스캘핑보다 덜 가혹하다는 게 보수적인 결론이에요.</p>';
    return t;
  }
  function monthBox(T) {
    if (!window.Months) return '';
    const now = Months.at(Date.now());
    const g = new Map();
    for (const t of T) { const c = monOf(t.openedAt); if (!c) continue; const k = c.code; const o = g.get(k) || { c, n: 0, open: 0, net: 0, roll: 0 }; o.n++; if (t.open) o.open++; else o.net += t.net || 0; const c2 = monOf(t.open ? Date.now() : t.closedAt); if (c2 && c2.code !== k) o.roll++; g.set(k, o); }
    let h = '<h2>월물별</h2><div class="box"><p>지금 주력 월물: <b class="acc">' + now.front.code + ' ' + now.front.name + '</b> · 만기 ' + now.front.expDay + (now.expiring ? ' · <span class="wrn">' + now.expiring.code + '(' + now.expiring.short + ')은 ' + now.expiring.expDay + ' 만기, 롤오버 주간</span>' : ' · 다음 롤오버 ' + now.front.rollDay) + '</p>';
    if (g.size) h += '<div class="tscroll"><table class="t stack"><thead><tr><th>월물</th><th class="n">거래</th><th class="n">끝난 거래 손익</th><th class="n">롤오버 넘긴 거래</th></tr></thead><tbody>' +
      [...g.values()].sort((a, b) => b.c.exp - a.c.exp).map((o) => '<tr><td><b>' + o.c.code + '</b> ' + o.c.name + '</td><td class="n">' + o.n + (o.open ? ' (진행 ' + o.open + ')' : '') + '</td><td class="n">' + sm(o.net, 'nq') + '</td><td class="n">' + (o.roll ? '<span class="wrn">' + o.roll + '번</span>' : '0') + '</td></tr>').join('') + '</tbody></table></div>';
    h += '<p class="mut sm">들어간 시각의 주력 월물로 나눠요. 나스닥 앱처럼 만기 주 월요일(롤오버)에 다음 월물로 넘어가요. 연습 앱 시세는 지수 기반이라 실제 월물 가격 차이(베이시스)는 없어요.</p></div>';
    return h;
  }
  function sizingBox() { return '<h2>지금 계좌로 시작 크기</h2><div class="box" id="sizeBox"><p class="mut">지금 변동성(1시간봉 ATR)을 받아 계산하는 중…</p></div>'; }
  async function fillSizing() {
    const box = $('sizeBox'); if (!box) return;
    const apps = [P.app].filter((a) => D.info[a] && D.info[a].has);
    if (!apps.length) { box.innerHTML = '<p class="mut">기록이 없어요.</p>'; return; }
    let h = '';
    for (const a of apps) {
      try {
        const bars = await Feed.recent(fk(a), '1h', 60);
        const atr = Ind.atr(bars, 14), A = atr[atr.length - 1], price = bars[bars.length - 1].close;
        const eq = D.info[a].cash;
        const z = Analyze.sizing(a, eq, A, a === 'nq' ? 20 : 1, price, null);
        if (!z) continue;
        const c = mc();
        if (a !== 'nq') { const st = Math.pow(10, -QD[c]); z.btc = +(Math.floor(z.btc / st + 1e-9) * st).toFixed(QD[c]); z.notionalX = z.btc * price / eq; }
        if (a === 'nq') h += '<p><b>나스닥</b> 계좌 ' + money(eq, 'nq') + ' → 한 번에 잃어도 되는 돈 1% = <b>' + money(z.risk, 'nq') + '</b>. 손절 거리 ATR 2배(1시간봉) = ' + z.stop.toFixed(1) + '포인트 → ' + (z.mnq > 0 ? '<b>MNQ ' + z.mnq + '계약</b>' : '<b class="wrn">MNQ 1계약도 1%를 넘어요</b>(1계약 손절 손실 = 계좌의 ' + pct(z.stop * 2 / eq * 100, 2) + '). 손절을 더 가까운 구조로 잡거나(짧은 봉) 쉬기') + (z.nq ? ' 또는 NQ ' + z.nq + '계약' : ' (NQ는 1계약도 너무 큼)') + '. 2%까지 늘려도 MNQ ' + z.mnqMax + '계약.' + (z.mnq > 0 ? ' 이때 쓰는 증거금은 계좌의 ' + pct(z.mnq * 4613 / eq * 100) + '.' : '') + '</p>';
        else h += '<p><b>' + COINN[c] + '</b> 계좌 ' + money(eq, 'btc') + ' → 1% = <b>' + money(z.risk, 'btc') + '</b>. 손절 거리 ATR 2배(1시간봉) = ' + px(z.stop) + ' USDT → <b>' + z.btc + ' ' + c + '</b> (계좌의 ' + z.notionalX.toFixed(1) + '배 크기). 레버리지 10배면 증거금은 계좌의 ' + pct(z.btc * price / 10 / eq * 100) + '.</p>';
      } catch (e) { h += '<p class="mut">' + APPN[a] + ' 시세를 받지 못했어요: ' + esc(e.message) + ' <button class="btn" data-again>다시 받기</button></p>'; }
    }
    h += '<p class="mut sm">"보유 증거금의 몇 %로 시작"은 정해진 표준이 없어요. 대신 손절에 걸렸을 때 잃는 돈을 계좌의 1%로 맞추는 게 여러 출처(CME 교육·터틀 규칙)가 권하는 보수적인 방법이에요. 스윙처럼 더 긴 봉으로 손절을 넓히면 수량은 그만큼 줄여요.</p>';
    if (box.isConnected) box.innerHTML = h;
  }
  function noData() {
    return '<div class="box"><p><b>아직 읽을 기록이 없어요.</b></p><p>이 앱은 같은 주소에 있는 <a href="../nq-futures-sim/" style="color:#8ab4ff">나스닥 선물 연습</a>, <a href="../btc-rotation-sim/" style="color:#8ab4ff">코인 선물 모의투자</a>의 기록을 바로 읽어요. 같은 폰·같은 브라우저에서 두 앱으로 거래하면 여기에 나타나요.</p><p>다른 기기 기록은 설정 탭의 "파일로 가져오기"를 쓰세요.</p></div>';
  }

  // ---------- 거래 목록 ----------
  function renderList() {
    const el = $('v-list');
    if (!D.trades.length) { el.innerHTML = noData(); return; }
    let h = '<div class="row-ctl"><span class="mut sm">' + D.trades.length + '개 거래 · 누르면 차트로 자세히</span> <button class="btn" id="btnAll">차트까지 전부 분석</button></div>';
    h += '<div class="tscroll"><table class="t stack"><thead><tr><th>점수</th><th>시작</th><th>종목</th><th>방향</th><th class="n">크기</th><th class="n">보유</th><th class="n">손익</th><th>찾은 것</th></tr></thead><tbody>';
    for (const t of D.trades) {
      const r = resOf(t);
      h += '<tr class="trow" data-k="' + esc(t.key) + '"><td><span class="g ' + r.grade + '">' + r.grade + '</span></td><td>' + dt(t.openedAt) + '</td><td>' + (t.acct === 'replay' ? '<span class="tag">과거 재생</span>' : (t.app === 'nq' ? t.inst + ' ' + monTag(t) : t.inst)) + '</td><td class="' + (t.side === 'long' ? 'pos' : 'neg') + '">' + (t.side === 'long' ? '롱' : '숏') + '</td><td class="n">' + unit(t) + '</td><td class="n">' + dur(t.holdMs) + '</td><td class="n">' + (t.open ? '<span class="tag">진행 중</span>' : sm(t.net, t.app)) + '</td><td class="wide">' + (r.lite.mistakes.map((m) => '<span class="tag bad">' + esc(m.t.replace(/\(.*\)/, '')) + '</span>').join('') || '<span class="tag ok">깨끗</span>') + (FULL.has(t.key) ? '' : ' <span class="mut sm">(차트 전)</span>') + '</td></tr>';
    }
    h += '</tbody></table></div>';
    el.innerHTML = h;
    labelTables(el);
    el.querySelectorAll('.trow').forEach((r) => (r.onclick = () => openTrade(r.dataset.k)));
    $('btnAll').onclick = analyzeAll;
  }
  let busy = false;
  async function analyzeAll() {
    if (busy) return; busy = true;
    const list = D.trades.filter((t) => !FULL.has(t.key)).slice(0, 60);
    let n = 0;
    for (const t of list) {
      try { await fullOf(t); n++; } catch (e) { /* 한 건 실패는 넘어감 */ }
      const b = $('btnAll'); if (b) b.textContent = '분석 중… ' + n + '/' + list.length;
    }
    busy = false;
    toast('분석 끝', n + '개 거래를 차트까지 봤어요', 'ok');
    render();
  }
  async function fullOf(t) {
    if (FULL.has(t.key)) return FULL.get(t.key);
    const mk = await Feed.forTrade(t);
    if (!mk.bars.length) throw new Error('받은 시세가 비어 있어요');
    mk.ind = Ind.all(mk.bars, { vwapHour: t.app === 'nq' ? 22 : 0 });
    if (t.app === 'btc') { try { mk.funding = await Feed.funding(t.openedAt - 86400e3, (t.closedAt || Date.now()), t.coin); } catch (e) { mk.funding = null; } }
    try { const d = await Feed.bars(t.app === 'nq' ? 'nq' : 'btc:' + t.coin, '1d', t.openedAt - 21 * 86400e3, t.openedAt); const r = d.slice(-20).map((x) => (x.high - x.low) / x.close * 100); r.sort((a, b) => a - b); mk.dayRange = r.length >= 5 ? r[Math.floor(r.length / 2)] : null; } catch (e) { mk.dayRange = null; } // 하루 폭은 가운데 값(급변한 날에 덜 휘둘림)
    const r = Analyze.full(t, mk);
    r.mk = mk;
    FULL.set(t.key, r);
    return r;
  }

  // ---------- 거래 하나 자세히 ----------
  let detChart = null, dSeq = 0; // dSeq: 늦게 온 답이 나중에 연 거래를 덮지 않게
  async function openTrade(key) {
    const t = D.trades.find((x) => x.key === key);
    if (!t) return;
    const my = ++dSeq;
    for (const v of ['sum', 'list', 'cope', 'mkt', 'rules', 'set']) $('v-' + v).classList.add('hide');
    const el = $('v-detail'); el.classList.remove('hide'); window.scrollTo(0, 0);
    const L = LITE.get(key);
    el.innerHTML = '<button class="btn back" id="btnBack">← 거래 목록</button>' + head(t, L) + '<p class="mut">차트와 그때 시세를 받는 중…</p>';
    $('btnBack').onclick = () => show('list');
    // 나스닥 옛 재생 거래(하이퍼리퀴드에 시세가 없는 시기): 집 PC 10년 자료가 있어야 차트를 그림
    if (t.app === 'nq' && t.openedAt < Date.now() - 4990 * 3600e3 && !Hist.ready && !(await Hist.warm())) {
      if (my !== dSeq) return;
      const st = Hist.status();
      el.innerHTML = '<button class="btn back" id="btnBack">← 거래 목록</button>' + head(t, L) +
        '<div class="box">이 거래는 옛 시기(10년 자료로 재생한 거래)라 하이퍼리퀴드 시세가 없어요. 집 PC의 <b>클로드\\차트자료\\나스닥</b> 폴더를 연결하면 그때 1분봉으로 분석해요(이 브라우저 안에서만 읽고 어디에도 올리지 않아요).<br>' +
        (st.can ? '<button class="btn" id="hiGo">' + (st.state === 'ask' ? '폴더 허용' : '차트자료 폴더 연결') + '</button>' : '<label class="btn">연도 파일 고르기<input type="file" id="hiFiles" multiple accept=".gz" hidden></label>') + '</div>' + checksHtml(t, L);
      $('btnBack').onclick = () => show('list');
      if ($('hiGo')) $('hiGo').onclick = async () => { try { if (await Hist.prepare()) openTrade(key); } catch (e) { toast('10년 자료를 못 열었어요', e.message, 'warn'); } };
      if ($('hiFiles')) $('hiFiles').onchange = async () => { try { if (await Hist.addFiles($('hiFiles').files)) openTrade(key); else toast('파일 이름 확인', 'NAS100_1분_연도.csv.gz 파일을 골라 주세요', 'warn'); } catch (e) { toast('파일을 못 읽었어요', e.message, 'warn'); } };
      return;
    }
    let r;
    try { r = await fullOf(t); } catch (e) {
      if (my !== dSeq) return;
      el.innerHTML = '<button class="btn back" id="btnBack">← 거래 목록</button>' + head(t, L) + '<div class="box neg">시세를 받지 못했어요: ' + esc(e.message) + ' <button class="btn" id="btnRe">다시 받기</button></div>' + checksHtml(t, L);
      $('btnBack').onclick = () => show('list'); $('btnRe').onclick = () => openTrade(key);
      return;
    }
    if (my !== dSeq || el.classList.contains('hide')) return;
    let h = '<button class="btn back" id="btnBack">← 거래 목록</button>' + head(t, r);
    h += '<p class="mut sm">' + r.tf + '봉 · ATR(14) ' + px(r.atr) + (r.err ? ' · ' + esc(r.err) : '') + '</p><div id="dChart" class="chart"></div>' + LEGEND;
    h += checksHtml(t, r);
    el.innerHTML = h;
    $('btnBack').onclick = () => show('list');
    if (detChart) { try { detChart.remove(); } catch (e) {} }
    detChart = makeChart($('dChart'), r.mk.bars, r.mk.ind, r.marks, r.lines, r.mk.ms);
    if (detChart) {
      const ei = Ind.idxAt(r.mk.bars, t.openedAt), xi = t.open ? r.mk.bars.length - 1 : Ind.idxAt(r.mk.bars, t.closedAt);
      const a = Math.max(0, ei - 60), b = Math.min(r.mk.bars.length - 1, xi + 25);
      try { detChart.timeScale().setVisibleRange({ from: toT(r.mk.bars[a].time), to: toT(r.mk.bars[b].time) }); } catch (e) { detChart.timeScale().fitContent(); }
    }
  }
  function head(t, r) {
    return '<h2><span class="g ' + r.grade + '">' + r.grade + '</span> ' + cname(t) + ' ' + (t.side === 'long' ? '<span class="pos">롱</span>' : '<span class="neg">숏</span>') + ' ' + unit(t) + ' ' + monTag(t) + ' · ' + (t.open ? '진행 중' : sm(t.net, t.app)) + '</h2>' +
      '<p class="mut sm">' + dt(t.openedAt) + ' → ' + (t.open ? '지금' : dt(t.closedAt)) + ' (' + dur(t.holdMs) + ', ' + Analyze.STYLE_KO[Analyze.styleOf(t.holdMs)] + ') · 평균 진입 ' + px(t.openAvg) + (t.closeAvg ? ' · 평균 정리 ' + px(t.closeAvg) : '') + ' · 끝: ' + esc(t.how) +
      (fin(t.eq0) ? ' · 시작 때 계좌 ' + money(t.eq0, t.app) : '') + (fin(r.lite.effLev) ? ' · 계좌 대비 ' + r.lite.effLev.toFixed(1) + '배' : '') + (fin(r.lite.r) ? ' · ' + r.lite.r.toFixed(2) + 'R' : '') + '</p>';
  }
  function checksHtml(t, r) {
    let h = '';
    if (r.lite.mistakes.length) h += '<h3>고칠 점 (점수 ' + r.score + ')</h3><div class="box">' + r.lite.mistakes.map((m) => '<div class="chk"><span class="ic">⚠️</span><div><b>' + esc(m.t) + ' <span class="mut sm">−' + m.w + '</span></b><span class="mut">' + esc(m.d) + '</span></div></div>').join('') + '</div>';
    if (r.lite.good.length) h += '<h3>잘한 점</h3><div class="box">' + r.lite.good.map((g) => '<div class="chk"><span class="ic">✅</span><div>' + esc(g) + '</div></div>').join('') + '</div>';
    if (r.checks && r.checks.length) h += '<h3>항목별 되짚기</h3><div class="box">' + r.checks.map((c) => '<div class="chk"><span class="ic">' + (c.ok === true ? '✅' : c.ok === false ? '❌' : '➖') + '</span><div><b>' + esc(c.t) + '</b><span class="mut">' + esc(c.d) + '</span></div></div>').join('') + '</div>';
    else h += '<div class="box mut">차트를 받으면 추세·추격·타이밍·손절 거리·추가 진입 후보·급변 장면을 더 봐요.</div>';
    if (r.adds && r.adds.length) h += '<h3>추가 진입 후보(결과를 알고 본 것)</h3><div class="box"><ul class="plain">' + r.adds.slice(0, 5).map((a) => '<li>' + dt(a.t) + ' · ' + px(a.px) + ' — ' + esc(a.why) + '</li>').join('') + '</ul><p class="mut sm">보수적인 추가 규칙(터틀): 이익 중일 때만, 처음 진입에서 ATR 0.5배씩 유리하게 갈 때 1번에 1단위, 모두 합쳐 4단위까지. 더할 때마다 전체 손절을 마지막 진입가에서 ATR 2배로 올려 총 위험이 처음 1R을 넘지 않게.</p></div>';
    return h;
  }

  // ---------- 변동성·보유법 (시장별) ----------
  // 지금 변동성은 1시간봉 ATR(14)을 지난 약 200시간의 가운데 값과 견줘서 본다. 숫자는 공부용 계산이고 권유가 아니다.
  const VOL = {}; // 시장별로 2분 동안 다시 받지 않음
  async function volNow(app) {
    const key = fk(app); // 코인은 종목마다 따로
    const c = VOL[key];
    if (c && c.v && Date.now() - c.at < 120e3) return c.v;
    if (c && c.p) return c.p;
    const p = volFetch(key); VOL[key] = { at: 0, p };
    try { return await p; } catch (e) { delete VOL[key]; throw e; }
  }
  async function volFetch(app) {
    const b = await Feed.recent(app, '1h', 300);
    if (!b || b.length < 60) throw new Error('시세가 모자라요');
    const atr = Ind.atr(b, 14), A = atr[atr.length - 1];
    const hist = atr.slice(-201, -1).filter(fin).sort((x, y) => x - y);
    const med = hist[Math.floor(hist.length / 2)];
    const cl = b.map((x) => x.close), last = cl[cl.length - 1];
    const e20 = Ind.ema(cl, 20), e50 = Ind.ema(cl, 50);
    const rng = (arr) => (Math.max(...arr.map((x) => x.high)) - Math.min(...arr.map((x) => x.low))) / arr[arr.length - 1].close * 100;
    const r24 = rng(b.slice(-24));
    const days = []; for (let i = b.length - 24; i - 24 >= 0; i -= 24) days.push(rng(b.slice(i - 24, i)));
    days.sort((x, y) => x - y);
    const r24med = days.length ? days[Math.floor(days.length / 2)] : null;
    const last22 = b.slice(-22);
    const v = { A, med, ratio: A / med, last, e20: e20[e20.length - 1], e50: e50[e50.length - 1], r24, r24med, hi22: Math.max(...last22.map((x) => x.high)), lo22: Math.min(...last22.map((x) => x.low)), t: b[b.length - 1].time, b };
    VOL[app] = { at: Date.now(), v };
    return v;
  }
  const lvOf = (x) => (x < 1.3 ? { c: 'l0', t: '보통' } : x < 2 ? { c: 'l1', t: '큼' } : { c: 'l2', t: '아주 큼' });
  function renderCope() {
    const a = P.app, nq = a === 'nq';
    const el = $('v-cope');
    let h = '<h2>' + (nq ? MKT.nq : COINN[mc()] + ' 선물') + ' · 변동성이 클 때 대처법</h2><p class="lead">경제지표 발표나 큰 뉴스로 가격이 크게 흔들릴 때 쓰는 보수적인 순서예요. 맨 위 숫자는 지금 시세로 계산해요.</p>';
    h += '<div class="box live" id="volBox"><p class="mut">지금 변동성을 계산하는 중…</p></div>';
    h += '<h3>경제지표 발표 때: 전 · 순간 · 뒤</h3><div class="steps">' +
      '<div class="step"><h4>발표 전<small>30분~1시간 전</small></h4><ul><li>새로 들어가지 않기</li><li>들고 있으면 손절 주문을 미리 걸어 두기</li><li>크기가 크면 미리 줄이기</li></ul></div>' +
      '<div class="step"><h4>발표 순간<small>첫 1~15분</small></h4><ul><li>첫 봉을 따라가지 않기 (위아래로 다 흔드는 때가 많음)</li><li>가격이 몇 틱씩 건너뛰어 손절이 정한 가격보다 나쁘게 체결될 수 있음(슬리피지)</li><li>시장가 주문 피하기</li></ul></div>' +
      '<div class="step"><h4>발표 뒤<small>15분 이후</small></h4><ul><li>첫 15분의 고점·저점이 정해질 때까지 기다리기</li><li>그 범위를 벗어난 뒤 되돌림에서, 평소보다 작게</li><li>방향이 안 나오면 그날은 쉬기</li></ul></div></div>';
    if (nq) h += '<h3>나스닥을 크게 흔드는 지표 (한국 시간)</h3><div class="tscroll"><table class="t stack"><thead><tr><th>지표</th><th>언제</th><th>한국 시간 (겨울 / 서머타임)</th><th>메모</th></tr></thead><tbody>' +
      '<tr><td><b>소비자물가(CPI)</b></td><td>매달 중순</td><td>밤 10:30 / 9:30</td><td class="wide">주가지수 선물은 물가 지표 서프라이즈에 특히 크게 반응(CME 분석)</td></tr>' +
      '<tr><td><b>고용보고서(비농업 고용)</b></td><td>보통 매달 첫 금요일</td><td>밤 10:30 / 9:30</td><td class="wide">하루 중 가장 큰 움직임이 나오는 날 중 하나</td></tr>' +
      '<tr><td><b>FOMC 금리 결정</b></td><td>1년 8번</td><td>새벽 4:00 / 3:00</td><td class="wide">30분 뒤 의장 기자회견에서 한 번 더 크게 흔들림</td></tr>' +
      '<tr><td><b>PCE 물가·PPI·소매판매</b></td><td>매달</td><td>밤 10:30 / 9:30</td><td class="wide">CPI보다는 작지만 방향을 바꾸기도 함</td></tr>' +
      '<tr><td><b>미국 정규장 시작</b></td><td>평일</td><td>밤 11:30 / 10:30</td><td class="wide">첫 30분은 거래가 몰려 흔들림이 큼</td></tr></tbody></table></div>';
    else h += '<h3>비트코인만의 신호</h3><div class="box"><ul class="plain">' +
      '<li><b>미국 지표도 함께 탐</b>: CPI·고용·FOMC 때 비트코인도 같이 크게 움직여요. 위의 순서를 똑같이 쓰세요 (CPI·고용 밤 10:30, FOMC 새벽 4:00, 서머타임 때 1시간 빠름).</li>' +
      '<li><b>펀딩비가 한쪽으로 크게 쏠림</b>: 계속 플러스면 롱이, 계속 마이너스면 숏이 몰린 상태예요. 몰린 쪽이 한꺼번에 강제청산되며 반대로 튀기 쉬워요 (시장 장면 탭에서 확인).</li>' +
      '<li><b>연쇄 강제청산</b>: 급등·급락하며 거래량이 평소의 3배 넘게 터지면 강제청산이 이어지는 중일 수 있어요. 첫 봉 추격 금지.</li>' +
      '<li><b>주말·새벽</b>: 거래가 얇아 작은 주문에도 크게 움직여요. 이때는 크기를 줄이세요.</li></ul></div>';
    h += '<h3>흔들림이 클 때 지킬 6가지</h3><ol class="how">' +
      '<li><b>크기 줄이기</b>손절 거리는 ATR(평균 흔들림)에 맞춰 넓히고, 수량은 그만큼 줄여서 "손절에 걸리면 계좌의 1%만 잃는다"를 그대로 지켜요. 흔들림이 2배면 수량은 절반.</li>' +
      '<li><b>' + (nq ? '증거금 여유 두기' : '레버리지 낮추기') + '</b>' + (nq ? '흔들림이 크면 증권사·거래소가 증거금을 올리기도 해요. 강제청산가가 손절보다 훨씬 멀리 있게 계좌에 여유를 남기세요.' : '계좌 대비 실제 크기를 ' + Analyze.R.levWarn.btc + '배 아래로. 레버리지가 클수록 강제청산가가 진입가에 붙어서, 보통 흔들림에도 청산될 수 있어요.') + '</li>' +
      '<li><b>추격하지 않기</b>크게 움직인 봉을 따라 들어가지 말고, 되돌림에서 버티는지 본 뒤에 들어가요.</li>' +
      '<li><b>더 긴 봉으로 보기</b>1·5분봉은 지표 때 잡음이 커요. 15분·1시간봉의 20·50EMA로 방향을 보세요.</li>' +
      '<li><b>주문은 지정가로</b>시장가는 슬리피지가 커요. 손절은 미리 걸되, 정한 가격보다 나쁘게 체결될 수 있다고 생각하고 크기를 정해요.</li>' +
      '<li><b>거래 수 줄이기</b>하루 계좌 ' + Analyze.R.dayLossPct + '%를 잃었거나 ' + Analyze.R.coolStreak + '번 연속 졌으면 그날은 끝.</li></ol>';
    h += '<h2>' + MKT[a] + ' · 포지션 유지 방법</h2><p class="lead">들어간 뒤에 "언제까지 들고, 언제 나오나"를 미리 정해 두는 방법이에요.</p>';
    h += '<div class="box live" id="holdBox"><p class="mut">들고 있는 포지션을 보는 중…</p></div>';
    h += '<ol class="how">' +
      '<li><b>들어가기 전에 3가지 정하기</b>① 손절 가격 ② 첫 목표(손절 거리의 1배 = 1R, 2배 = 2R) ③ "이 거래가 틀렸다"고 볼 조건(예: 1시간봉 종가가 20EMA 반대편).</li>' +
      '<li><b>손절은 바로 걸고, 불리한 쪽으로는 안 옮기기</b>앱의 TP/SL로 걸어 두세요. 손절은 이익 쪽으로만 옮겨요. 더 버티려고 멀리 옮기는 게 가장 비싼 습관이에요.</li>' +
      '<li><b>1R 이익이 나면 위험 줄이기</b>절반을 익절하거나, 손절을 본전 근처로. 단, 흔들림이 클 땐 본전 손절이 바로 걸리기 쉬워서 ATR 1배쯤 여유를 둬요.</li>' +
      '<li><b>추세가 살아 있는 동안 들고 가기</b>롱이면 1시간봉 종가가 20EMA 위에서 저점이 높아지는 동안, 숏이면 반대. 들어간 이유가 깨지면 손익과 상관없이 정리.</li>' +
      '<li><b>따라가는 손절(샹들리에 방식)</b>롱: 들어간 뒤 최고가 − ATR 3배. 숏: 들어간 뒤 최저가 + ATR 3배. 손절은 이 값이 유리해질 때만 따라 옮겨요. 이익이 커질수록 손절이 따라와 이익을 지켜요. 위 상자에 지금 값이 있어요.</li>' +
      '<li><b>더 사는 건 이익 중에만</b>불타기는 ATR 0.5배씩 유리할 때 1단위, 그때마다 전체 손절을 올려요. 손실 중 물타기는 하지 않기.</li>' +
      '<li><b>시간 손절</b>예상한 시간 안에 안 움직이면 정리해요(예: 단타는 그날 안, 스윙은 3~5일). 돈이 묶여 있는 것도 위험이에요.</li>' +
      (nq ? '<li><b>나스닥: 쉬는 시간·주말·월물 넘기기</b>CME는 매일 1시간(한국 아침 7~8시, 서머타임 6~7시) 쉬고 주말에 닫혀요. 넘겨서 들고 가면 다음 열릴 때 건너뛴 가격(갭)으로 시작할 수 있으니 크기를 줄이거나 손절 여유를 두세요. 만기 주 월요일엔 다음 월물로 넘어가요(나스닥 앱 위쪽 월물 표시).</li>'
        : '<li><b>비트코인: 펀딩비와 주말</b>무기한 선물은 정해진 시각마다 펀딩비를 주고받아요(코인 앱 위쪽 남은 시간). 롱이 많을 때 롱을 오래 들면 계속 비용이 나가요. 주말·새벽은 얇아서 갑자기 튈 수 있으니 크기를 줄여요.</li>') +
      '<li><b>강제청산가는 손절보다 늘 멀리</b>손절이 먼저 걸려야 해요. 들고 있는 동안 손실이 커지면 추가 증거금을 넣기보다 줄이는 쪽이 보수적이에요.</li></ol>';
    h += '<div class="box"><b>참고한 곳</b><ul class="src sm">' +
      '<li>CME — 경제지표가 시장에 주는 영향 — <a href="https://www.cmegroup.com/insights/economic-research/2025/how-fx-equities-trade-economic-data-sets.html" target="_blank" rel="noopener">cmegroup.com</a></li>' +
      '<li>CME — 경제 일정과 선물 — <a href="https://www.cmegroup.com/education/courses/master-the-trade-futures/expanding-your-futures-knowledge/master-the-trade-economic-events" target="_blank" rel="noopener">cmegroup.com</a></li>' +
      '<li>StoneX — 경제 일정과 변동성 관리 — <a href="https://futures.stonex.com/blog/managing-market-volatility-futures-economic-calendar" target="_blank" rel="noopener">futures.stonex.com</a></li>' +
      '<li>Topstep — 지표 발표 때 슬리피지 — <a href="https://help.topstep.com/en/articles/8284211" target="_blank" rel="noopener">help.topstep.com</a></li>' +
      '<li>Chuck LeBeau — 샹들리에 따라가는 손절(ATR 3배) — <a href="https://community.tradestation.com/discussions/data/20050225165005lebeau.pdf" target="_blank" rel="noopener">tradestation.com</a></li></ul>' +
      '<p class="mut sm">"발표 뒤 15분 기다리기"·"1R에서 절반 익절" 같은 숫자는 정해진 표준이 아니라 이 앱이 고른 보수적인 습관이에요. 공부용이고 매수·매도 권유가 아니에요.</p></div>';
    el.innerHTML = h;
    labelTables(el);
    fillVol(a);
  }
  async function fillVol(a) {
    const vb = $('volBox'), hb = $('holdBox');
    let v;
    try { v = await volNow(a); } catch (e) { if (vb) vb.innerHTML = '<p class="neg">시세를 받지 못했어요: ' + esc(e.message) + ' <button class="btn" data-again>다시 받기</button></p>'; if (hb) hb.innerHTML = holdHtml(a, null); return; }
    if (P.app !== a || !vb || !vb.isConnected) return;
    const c = mc();
    const L = lvOf(v.ratio), nq = a === 'nq';
    const eq = D.info[a] && D.info[a].has ? D.info[a].cash : null;
    const stopNow = 2 * v.A, stopMed = 2 * v.med;
    let size = '';
    if (fin(eq) && eq > 0) {
      if (nq) { const n1 = Math.floor(eq * 0.01 / (stopNow * 2)), n0 = Math.floor(eq * 0.01 / (stopMed * 2)); size = '<p>실시간 계좌 ' + money(eq, 'nq') + ' · 1% 규칙(손절 = ATR 2배)으로 MNQ: 평소 <b>' + n0 + '계약</b> → 지금 <b class="' + (n1 < n0 ? 'wrn' : '') + '">' + n1 + '계약</b>' + (n1 < 1 ? ' <span class="wrn">(1계약도 1%를 넘어요 — 쉬거나 손절을 더 가까운 구조로)</span>' : '') + '</p>'; }
      else { const q1 = eq * 0.01 / stopNow, q0 = eq * 0.01 / stopMed; size = '<p>실시간 계좌 ' + money(eq, 'btc') + ' · 1% 규칙(손절 = ATR 2배)으로 ' + COINN[c] + ' 평소 <b>' + q0.toFixed(QD[c]) + ' ' + c + '</b> → 지금 <b class="' + (q1 < q0 ? 'wrn' : '') + '">' + q1.toFixed(QD[c]) + ' ' + c + '</b></p>'; }
    }
    const trend = v.last > v.e20 && v.e20 > v.e50 ? '<span class="pos">오름 추세</span> <small class="mut">가격 > 20EMA > 50EMA</small>' : v.last < v.e20 && v.e20 < v.e50 ? '<span class="neg">내림 추세</span> <small class="mut">가격 < 20EMA < 50EMA</small>' : '<span class="mut">방향 섞임</span> <small class="mut">20·50EMA 사이</small>';
    vb.innerHTML = '<p><b>지금 변동성</b> <span class="level ' + L.c + '">' + L.t + '</span> <span class="mut sm">1시간봉 · ' + dt(v.t) + ' 봉까지</span></p>' +
      '<div class="kv"><div><span>지금 흔들림(ATR 14)</span><b>' + px(v.A) + (nq ? 'pt' : '') + '</b></div><div><span>평소(지난 약 200시간 가운데 값)</span><b>' + px(v.med) + (nq ? 'pt' : '') + '</b></div><div><span>평소 대비</span><b class="' + (v.ratio >= 1.3 ? 'wrn' : '') + '">' + v.ratio.toFixed(2) + '배</b></div>' +
      '<div><span>최근 24시간 폭</span><b>' + pct(v.r24, 2) + '</b>' + (fin(v.r24med) ? ' <small class="mut">평소 ' + pct(v.r24med, 2) + '</small>' : '') + '</div><div><span>1시간봉 추세</span><b>' + trend + '</b></div><div><span>손절 거리(ATR 2배)</span><b>' + px(stopNow) + (nq ? 'pt</b> <small class="mut">MNQ 1계약 $' + (stopNow * 2).toFixed(0) + '</small>' : ' USDT</b>') + '</div></div>' +
      size + '<p class="mut sm">평소 대비 1.3배 아래 = 보통, 1.3~2배 = 큼, 2배 넘음 = 아주 큼(이 앱의 기준). 크면 아래 순서대로 크기부터 줄이세요.</p>';
    if (hb && hb.isConnected) hb.innerHTML = holdHtml(a, v);
  }
  function holdHtml(a, v) {
    const open = D.trades.filter((t) => t.open && t.app === a && t.acct === 'live' && (a === 'nq' || t.coin === mc())); // 과거 재생 계좌는 지금 시세와 시각이 달라 빼요 · 코인은 지금 시세를 받은 종목만
    const others = a === 'nq' ? [] : D.trades.filter((t) => t.open && t.app === a && t.acct === 'live' && t.coin !== mc());
    const note = others.length ? '<p class="mut sm">다른 코인 포지션(' + [...new Set(others.map((t) => t.coin))].join('·') + ')은 위 코인 버튼에서 그 종목을 고르면 봐요.</p>' : '';
    if (!open.length) return note + '<p><b>지금 들고 있는 포지션이 없어요.</b> ' + (v ? '참고로 지금 시세의 샹들리에 값은 롱 <b>' + px(v.hi22 - 3 * v.A) + '</b> · 숏 <b>' + px(v.lo22 + 3 * v.A) + '</b>이에요(1시간봉 최근 22봉 최고·최저 ± ATR 3배). 들어간 뒤에는 들어간 뒤의 최고·최저가로 다시 계산해요.' : '') + '</p>';
    return note + '<p><b>지금 들고 있는 포지션</b></p>' + open.map((t) => {
      const L = t.side === 'long';
      let s = '<div class="chk"><span class="ic">' + (L ? '🟢' : '🔴') + '</span><div><b>' + (L ? '롱' : '숏') + ' ' + unit(t) + ' ' + monTag(t) + ' · 평균 진입 ' + px(t.openAvg) + (t.acct === 'replay' ? ' <span class="tag">과거 재생</span>' : '') + '</b>';
      if (v) {
        // 샹들리에: 들어간 뒤(1시간봉) 가장 좋았던 가격에서 ATR 3배
        const since = v.b.filter((x) => x.time >= t.openedAt).concat([{ high: Math.max(t.openAvg, v.last), low: Math.min(t.openAvg, v.last) }]);
        const best = L ? Math.max(...since.map((x) => x.high)) : Math.min(...since.map((x) => x.low));
        const ch = L ? best - 3 * v.A : best + 3 * v.A;
        const hit = L ? v.last <= ch : v.last >= ch;
        const up = (L ? v.last - t.openAvg : t.openAvg - v.last);
        const R1 = fin(t.sl) && t.sl > 0 ? Math.abs(t.openAvg - t.sl) : null;
        const brk = L ? v.last < v.e20 : v.last > v.e20;
        s += '<span class="mut">지금 ' + px(v.last) + ' · 진입 대비 ' + (up >= 0 ? '<span class="pos">+' : '<span class="neg">') + px(up) + (a === 'nq' ? 'pt' : '') + '</span>' +
          ' · 따라가는 손절(샹들리에) <b class="acc">' + px(ch) + '</b>' + (hit ? ' <span class="wrn">(가격이 이미 넘어섬 — 이 방식으로는 정리 신호)</span>' : (L ? ch > t.openAvg : ch < t.openAvg) ? ' <span class="pos">(본전보다 유리 — 이익을 지키는 손절)</span>' : '') +
          (fin(t.sl) && t.sl > 0 ? ' · 내 손절 ' + px(t.sl) + (R1 ? ' (지금 ' + (up / R1).toFixed(2) + 'R)' : '') : ' · <span class="wrn">손절이 안 걸려 있어요</span>') +
          ' · 1시간봉 20EMA ' + px(v.e20) + (brk ? ' <span class="wrn">— 가격이 20EMA 반대편: 들어간 이유가 아직 맞는지 확인</span>' : ' <span class="pos">— 추세 쪽</span>') + '</span>';
      }
      return s + '</div></div>';
    }).join('');
  }

  // ---------- 시장 장면 ----------
  let mChart = null, mSeq = 0; // mSeq: 늦게 온 답이 바꾼 시장·코인·기간을 덮지 않게
  $('mRange').onchange = () => { P.mRange = $('mRange').value; saveP(); };
  $('mGo').onclick = loadMarket;
  async function loadMarket() {
    const my = ++mSeq;
    const app = P.app, [tf, n] = $('mRange').value.split(':');
    $('mOut').innerHTML = '<p class="mut">시세를 받는 중…</p>';
    try {
      const bars = await Feed.recent(fk(app), tf, +n);
      if (my !== mSeq) return;
      const ind = Ind.all(bars, { vwapHour: app === 'nq' ? 22 : 0 });
      let funding = null;
      if (app === 'btc') { try { funding = await Feed.funding(bars[0].time, Date.now(), mc()); } catch (e) {} }
      if (my !== mSeq) return;
      const evs = Analyze.events(bars, ind, { funding });
      const st = Analyze.eventStats(evs);
      if (mChart) { try { mChart.remove(); } catch (e) {} }
      mChart = makeChart($('mChart'), bars, ind, evs.filter((e) => e.type !== 'volUp' && e.type !== 'volDown').map((e) => ({ t: e.t, px: e.px, kind: e.type, txt: Analyze.EV_SHORT[e.type] })), [], Feed.TF_MS[tf]);
      let h = LEGEND + '<h2>이 기간 장면 통계 (' + evs.length + '번)</h2><div class="tscroll"><table class="t stack"><thead><tr><th>장면</th><th class="n">횟수</th><th class="n">12봉 뒤 가격 변화</th><th class="n">12봉 뒤 올라 있던 비율</th><th class="n">출발점까지 되돌림</th><th class="n">추격했다면</th><th class="n">되돌림 기다렸다면</th><th>이 기간엔</th></tr></thead><tbody>';
      for (const k of ['sqUp', 'sqDown', 'brkUp', 'brkDown', 'volUp', 'volDown']) {
        const s = st[k]; if (!s) continue;
        h += '<tr><td>' + Analyze.EV_KO[k] + '</td><td class="n">' + s.n + '</td><td class="n">' + pctS(s.avgAfter) + '</td><td class="n">' + pct(s.upPct, 0) + '</td><td class="n">' + pct(s.retestPct, 0) + '</td><td class="n">' + pctS(s.chase) + '</td><td class="n">' + pctS(s.wait) + '</td><td>' + verdict(s) + '</td></tr>';
      }
      h += '</tbody></table></div><p class="mut sm">"추격했다면" = 장면 봉 끝 가격에 그 방향으로 들어갔을 때 24봉 뒤 결과. "되돌림 기다렸다면" = 출발점까지 되돌아왔을 때 들어갔을 때 결과(되돌아온 경우만). 수수료 빼기 전, 지난 데이터 기준이에요.</p>';
      if (app === 'btc' && funding && funding.length) { const f = funding[funding.length - 1]; const neg = funding.slice(-9).filter((x) => x.rate < 0).length; h += '<div class="box">최근 펀딩비 ' + (f.rate * 100).toFixed(4) + '% · 최근 9번 중 마이너스 ' + neg + '번. ' + (neg >= 6 ? '<b class="wrn">숏이 몰려 있는 편 — 가격이 버티면 숏스퀴즈가 나기 쉬운 상태.</b>' : '숏이 크게 몰린 상태는 아니에요.') + '</div>'; }
      h += playbook();
      $('mOut').innerHTML = h;
      labelTables($('mOut'));
    } catch (e) { if (my === mSeq) $('mOut').innerHTML = '<div class="box neg">시세를 받지 못했어요: ' + esc(e.message) + '</div>'; }
  }
  function verdict(s) {
    if (!fin(s.chase) || !fin(s.wait)) return '<span class="mut">비교 못 함</span>';
    const few = s.n < 5 ? ' <span class="mut sm">(' + s.n + '번뿐)</span>' : '';
    return (s.wait >= s.chase ? '<span class="pos">기다림이 나음</span>' : '<span class="wrn">추격이 나음</span>') + few;
  }
  const pctS = (x) => (fin(x) ? '<span class="' + (x > 0 ? 'pos' : x < 0 ? 'neg' : '') + '">' + (x > 0 ? '+' : '') + x.toFixed(2) + '%</span>' : '-');
  function playbook() {
    return '<h2>거래량 터지며 급등·급락할 때 (보수적인 방법)</h2><div class="box"><ul class="plain">' +
      '<li><b>숏스퀴즈 의심</b>(떨어지던 중 거래량 3배 넘게 터지며 직전 20봉 고점 돌파): 첫 급등 봉을 <b>따라 사지 않기</b>. 출발점(돌파 지점)까지 되돌아와 지지되는지 보고, 거래량이 줄며 눌릴 때 작게. 숏은 급등 중에 잡지 않기 — 윗꼬리·거래량 감소·전 고점 돌파 실패를 본 뒤에.</li>' +
      '<li><b>롱 강제청산 쏟아짐 의심</b>(오르던 중 거래량 터지며 저점 이탈): 반대로 생각. 첫 급락 봉에 숏 추격 금지, 떨어지는 칼날 롱도 금지. 되돌림이 이전 지지(이제 저항)에서 막히는지 확인.</li>' +
      '<li><b>들고 있는 포지션 반대로 터지면</b>: 버티기보다 줄이거나 손절. 물타기 금지.</li>' +
      '<li><b>코인</b>: 펀딩비가 계속 마이너스 + 가격이 안 빠지면 숏이 몰린 상태(스퀴즈 준비). 급등하며 미결제약정이 크게 줄면 숏 강제청산이 일어나는 중.</li>' +
      '<li>위 표의 "추격했다면"과 "되돌림 기다렸다면"을 비교해, 이 시장에서 어느 쪽이 나았는지 직접 확인하세요.</li></ul></div>';
  }

  // ---------- 규칙 ----------
  function renderRules() {
    const R = Analyze.R;
    const src = (list) => '<ul class="src sm">' + list.map(([t, u]) => '<li>' + esc(t) + ' — <a href="' + u + '" target="_blank" rel="noopener">' + u + '</a></li>').join('') + '</ul>';
    $('v-rules').innerHTML = '<h2>이 앱이 쓰는 규칙과 출처</h2><p class="mut sm">여러 출처가 함께 권하는 보수적인 규칙만 골랐어요. 출처끼리 숫자가 다르면 더 조심스러운 쪽을 썼습니다.</p>' +
      '<div class="box"><b>1. 크기: 한 번에 계좌의 1% (많아도 ' + R.riskMax + '%)</b><p>수량 = (계좌 × 1%) ÷ (손절 거리 × 1포인트 값). MNQ 1포인트 $2, NQ $20. 손절이 없으면 ATR ' + R.stopAtr + '배를 손절로 가정해 계산해요. CME는 초보에게 1~3%, 대부분은 1%.</p>' + src([['CME 교육 — Proper Position Size', 'https://cmegroup.com/education/courses/trade-and-risk-management/proper-position-size.html'], ['CME 교육 — The 2% Rule', 'https://www.cmegroup.com/education/courses/trade-and-risk-management/the-2-percent-rule.html'], ['EBC 1% 리스크 규칙', 'https://www.ebc.com/kr/forex/311407.html']]) + '</div>' +
      '<div class="box"><b>2. 레버리지: 계좌 대비 ' + R.levWarn.btc + '배 넘으면 경고, ' + R.levBad.btc + '배 넘으면 과다</b><p>레버리지가 클수록 강제청산가가 진입가에 가까워져요. 손절이 청산가보다 먼저 걸리게 정해야 해요. 초보 코인 레버리지 권고는 2배 이하~5배(출처마다 다름).</p>' + src([['OKX — How to set leverage', 'https://www.okx.com/learn/how-to-set-leverage-on-x-perps'], ['OKX — When would my order be liquidated', 'https://www.okx.com/learn/when-would-my-order-be-liquidated'], ['CoinEx 아카데미 — 강제청산 줄이기', 'https://www.coinex.com/ko/academy/detail/158-what-is-forced-liquidation-and-how-to-mitigate-liquidation-risks']]) + '</div>' +
      '<div class="box"><b>3. 손절 위치: 직전 스윙 너머 또는 ATR 1~2배</b><p>보통 흔들림에 걸리는 곳(ATR ' + R.tightAtr + '배보다 가까움)은 피하고, ATR ' + R.wideAtr + '배보다 멀면 크기를 줄여요. 터틀은 2N(ATR 2배), 레이너 테오는 눌림 저점에서 ATR 1배 아래.</p>' + src([['CME — Controlling Risk', 'https://cmegroup.com/education/courses/trade-and-risk-management/controlling-risk.html'], ['StockCharts — Chandelier Exit', 'https://chartschool.stockcharts.com/table-of-contents/technical-indicators-and-overlays/technical-overlays/chandelier-exit'], ['Rayner Teo — 50-day MA', 'https://www.tradingwithrayner.com/50-day-moving-average']]) + '</div>' +
      '<div class="box"><b>4. 진입: 추세 쪽, 추격 말고 되돌림</b><p>20·50EMA로 추세를 보고 그 방향만. 진입가가 20EMA에서 ATR ' + R.chaseAtr + '배 넘게 떨어져 있거나 직전 3봉이 ATR ' + R.impulseAtr + '배 넘게 움직였으면 "추격". VWAP은 단타의 기준선이지 그 자체로 신호는 아님.</p>' + src([['Rayner Teo — 50-day MA', 'https://www.tradingwithrayner.com/50-day-moving-average'], ['Babypips — VWAP', 'https://www.babypips.com/learn/forex/how-to-use-volume-weighted-average-price-vwap'], ['Tastytrade — VWAP', 'https://tastytrade.com/learn/platforms-and-tools/charts/what-is-vwap/']]) + '</div>' +
      '<div class="box"><b>5. 추가 진입: 이익 중에만(불타기), 물타기 금지</b><p>터틀: ATR 0.5배씩 유리하게 갈 때마다 1단위, 최대 4단위, 더할 때마다 전체 손절을 마지막 진입에서 2N으로. 손실 중 추가(물타기)는 "절대 하지 말 것"(StoneX)~"초보에게 비추천"(Babypips).</p>' + src([['TrendSpider — Turtle Trading', 'https://trendspider.com/learning-center/richard-dennis-turtle-trading-strategy/'], ['Wikipedia — Pyramid trading', 'https://en.wikipedia.org/wiki/Pyramid_trading'], ['StoneX — The number one rule of trading', 'https://futures.stonex.com/blog/the-number-one-rule-of-trading'], ['Babypips — Scaling into losing positions', 'https://www.babypips.com/school/scaling-into-losing-positions.html']]) + '</div>' +
      '<div class="box"><b>6. 보유 방식: 거래가 적을수록 덜 가혹</b><p>대만 단타 개인 중 꾸준히 이익은 1% 미만, 브라질 선물 단타 300일 넘게 한 사람의 97%가 손실. 잦은 거래는 수수료로 이익이 깎여요. 내 기록의 방식별 기대값을 요약 탭에서 비교하세요.</p>' + src([['Barber, Lee, Liu, Odean — Day Trading Skill', 'https://faculty.haas.berkeley.edu/odean/papers/day%20traders/Day%20Trading%20Skill%20110523.pdf'], ['Chague 외 — Day Trading for a Living?', 'https://ideas.repec.org/p/spa/wpaper/2019wpecon47.html'], ['Barber & Odean 2000', 'https://econpapers.repec.org/RePEc:bla:jfinan:v:55:y:2000:i:2:p:773-806']]) + '</div>' +
      '<div class="box"><b>7. 거래량 급증·숏스퀴즈</b><p>거래량이 20봉 평균의 ' + R.volSpike + '배 넘고 봉 길이가 ATR ' + R.spikeRangeAtr + '배 넘으면 "장면". 떨어지던 중 위로 터지며 20봉 고점 돌파 = 숏스퀴즈 의심. 첫 봉 추격 금지, 되돌림 지지 확인 뒤. 코인은 펀딩비 계속 마이너스 + 미결제약정 증가가 스퀴즈 준비 신호.</p>' + src([['Kraken — Short squeeze', 'https://www.kraken.com/learn/short-squeeze'], ['Bybit — Short squeeze mechanics', 'https://www.bybit.com/en/wiki/article/what-is-a-short-squeeze-crypto-mechanics/'], ['EBC — Failed chart patterns', 'https://www.ebc.com/forex/failed-chart-patterns-how-to-spot-false-breakouts-bull-traps-and-invalidation']]) + '</div>' +
      '<div class="box"><b>8. 계좌 지키기</b><p>하루 계좌 ' + R.dayLossPct + '% 잃으면 그날 끝, ' + R.coolStreak + '번 연속 손실이면 쉬기, 손실 뒤 ' + Math.round(R.revengeMs / 60e3) + '분 안 재진입은 "복수 매매" 표시. 50% 잃으면 100% 벌어야 원금(CME).</p>' + src([['CME — Controlling Risk', 'https://cmegroup.com/education/courses/trade-and-risk-management/controlling-risk.html'], ['LuxAlgo — R-multiple framework', 'https://www.luxalgo.com/library/concept/r-multiple-framework.md'], ['NinjaTrader prop — risk parameters', 'https://prop.ninjatrader.com/Blogs/Prop-Firm-Risk-Parameters']]) + '</div>' +
      '<div class="box"><b>참고한 공개 코드(아이디어만, 코드 복사 없음)</b>' + src([['tradermonty/claude-trading-skills (MIT) — 매매 복기·서킷 브레이커·실수 태그', 'https://github.com/tradermonty/claude-trading-skills'], ['LuxAlgo/trade-journal (MIT) — 기대값·손익비·MAE/MFE', 'https://github.com/LuxAlgo/trade-journal'], ['xgboosted/pandas-ta-classic (MIT) — 스퀴즈·지표', 'https://github.com/xgboosted/pandas-ta-classic']]) + '<p class="mut sm">인스타그램은 검색이 안 돼 넣지 못했어요.</p></div>';
  }

  // ---------- 설정 ----------
  function renderSet() {
    const i = D.info;
    const L = Data.linkStatus();
    const row = (a) => { const s = L[a], o = s.own; return '<tr><td><b>' + MKT[a] + '</b></td><td>' + (o ? '<span class="pos">✓ 연결됨</span>' : s.imp ? '<span class="wrn">가져온 파일 사용</span>' : '<span class="neg">이 브라우저에 기록 없음</span>') + '</td><td class="n">' + (o ? o.trades + '번' + (o.open ? ' · 진행 ' + o.open : '') : '-') + '</td><td class="n">' + (o && o.last ? dt(o.last) : '-') + '</td></tr>'; };
    let lk = '<h2>연습 앱 연동</h2><div class="box"><div class="tscroll"><table class="t stack"><thead><tr><th>연습 앱</th><th>상태</th><th class="n">끝난 거래</th><th class="n">마지막 체결</th></tr></thead><tbody>' + row('nq') + row('btc') + '</tbody></table></div>' +
      '<p class="sm">세 앱이 같은 주소(' + esc(location.host || '이 기기') + ')에 있어서, <b>같은 기기 · 같은 브라우저</b>로 열면 따로 설정 없이 두 연습 앱 기록을 바로 읽어요(읽기만, 바꾸지 않음). 연습 앱에서 거래하면 이 화면으로 돌아올 때 새로 읽어요.</p>' +
      '<ul class="plain sm mut"><li><b>안드로이드(크롬)</b>: 크롬에서 열든, 홈 화면에 설치한 앱으로 열든 같은 기록을 써요.</li><li><b>아이폰</b>: 홈 화면에 추가한 아이콘은 앱마다 저장 공간이 따로라 서로 못 읽어요. 세 앱 모두 <b>사파리에서 그대로</b> 열거나, 아래 "파일로 내보내기 → 가져오기"를 쓰세요.</li><li><b>다른 컴퓨터·다른 브라우저</b>(크롬↔엣지, 시크릿 창 포함): 기록이 따로예요. 파일로 옮기세요.</li><li>브라우저 "사이트 데이터 삭제"를 하면 연습 기록도 함께 지워져요.</li></ul></div>';
    $('v-set').innerHTML = lk + '<h2>기록 가져오기</h2><div class="box"><p>' + ['nq', 'btc'].map((a) => APPN[a] + ': ' + (i[a] ? i[a].from : '-')).join(' · ') + '</p>' +
      '<p class="mut sm">같은 폰·같은 브라우저의 두 앱 기록은 자동으로 읽어요(읽기만, 두 앱 기록은 바꾸지 않음). 다른 기기 기록은 그 기기에서 "파일로 내보내기" → 여기서 "파일로 가져오기".</p>' +
      '<div class="row-ctl"><button class="btn" id="btnExp">이 기기 기록 파일로 내보내기</button><label class="btn">파일로 가져오기<input type="file" id="inImp" accept=".json,application/json" class="hide"></label><button class="btn" id="btnClr">가져온 파일 지우기</button></div></div>' +
      '<h2>앱 정보</h2><div class="box"><p>매매 복기 v' + APP_VERSION + '</p><p><a href="../nq-futures-sim/" style="color:#8ab4ff">나스닥 선물 연습 열기</a> · <a href="../btc-rotation-sim/" style="color:#8ab4ff">코인 선물 모의투자 열기</a></p>' + (window.updButton ? window.updButton(APP_VERSION) : '') + '</div>';
    labelTables($('v-set'));
    $('btnExp').onclick = () => { const blob = new Blob([Data.exportText()], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '매매기록_' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); };
    $('inImp').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const r = Data.importText(await f.text()); toast(r.ok ? '가져옴' : '못 가져옴', r.msg, r.ok ? 'ok' : 'bad'); refresh(); };
    $('btnClr').onclick = () => { Data.clearImport(); toast('지웠어요', '가져온 파일 기록만 지웠어요', 'ok'); refresh(); };
  }

  // 두 앱에서 기록이 바뀌면(다른 탭) 다시 읽기
  window.addEventListener('storage', (e) => { if (e.key === Data.KEYS.nq || e.key === Data.KEYS.btc) { FULL.clear(); refresh(); } });
  window.addEventListener('focus', () => refresh());

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  Hist.init().catch(() => {}); // 나스닥 10년 자료 폴더를 기억하고 있는지만 확인(묻지 않음, 나스닥 선물 연습 앱과 같은 기억)
  setApp(P.app);
  refresh();
  show(P.tab === 'detail' ? 'list' : P.tab);
})();
