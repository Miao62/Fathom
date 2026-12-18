globalThis.QLLab = {
  create(ui) {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const A = QLResearch,
      E = QLEngine,
      R = QLRules;
    const { html: h, icon, fmt, pct, signed, money, context, apply, toast, modal, saveBlob, csvCell } = ui;
    const charts = QLLabCharts.create(ui),
      pool = QLPool.createPool();
    const dialog = $('research'),
      form = $('labConfig'),
      panel = $('labResults');
    const val = (id) => $(id).value;
    const num = (x) => fmt(x, 0);
    const queueKey = 'hengce.research.settings.1';
    const metricText = { total: '总收益率', maxDD: '最大回撤', sharpe: '夏普比率' };
    const modeText = { grid: '参数寻优', combo: '组合搜索', walk: '滚动验证', mc: '蒙特卡洛' };
    const verbs = { grid: '开始寻优', combo: '开始搜索', walk: '滚动验证', mc: '开始模拟' };
    const labels = {
      running: '计算中',
      pausing: '正在暂停',
      paused: '已暂停',
      complete: '已完成',
      failed: '计算失败',
      stopped: '已停止',
    };
    const dollar = (x) => money(x, 0);
    const txt = (id, label, value, attr = '') =>
      `<input id="${id}" aria-label="${h(label)}" value="${h(value)}" ${attr}>`;
    const textArea = (id, label, code, extra = '') =>
      `<textarea spellcheck="false" id="${id}" aria-label="${h(label)}" maxlength="4800" ${extra}>${h(code)}</textarea>`;
    function select(id, list, current, label, cls = '') {
      return `<select id="${id}" aria-label="${h(label)}" class="${cls}">${list
        .map(
          ([k, v]) =>
            `<option value="${h(k)}" ${String(k) === String(current) ? 'selected' : ''}>${h(v)}</option>`,
        )
        .join('')}</select>`;
    }
    const field = (label, control) => `<label class="lrField"><span>${label}</span>${control}</label>`;
    const number = (id, label, value, extra = '') =>
      field(label, txt(id, label, value, `type="number" step="any" ${extra}`));
    const pair = (a, b) => `<div class="lrPair">${a + b}</div>`;
    const title = (text, link = '') => `<div class="lrTitle"><strong>${text}</strong>${link}</div>`;
    const note = (s) => `<div class="lrNote">${s}</div>`;
    function segment(items, active, what) {
      return `<div class="lrSegment">${items.map(([k, v]) => `<button data-${what}="${h(k)}" aria-pressed="${active === k}">${h(v)}</button>`).join('')}</div>`;
    }
    function cards(items) {
      $('labSummary').innerHTML = items
        .map(
          ([k, val, hint]) =>
            `<section><span>${k}</span><strong>${val}</strong>${hint ? `<small>${hint}</small>` : ''}</section>`,
        )
        .join('');
    }
    const lg = (s, c) => `<span class="lrLegend"><b style="background:${c}"></b>${s}</span>`;
    const badge = (s, t = 'badge') => `<span class="${t}">${h(s)}</span>`;
    const noteError = (message) => {
      $('labError').hidden = !message;
      $('labError').textContent = message || '';
    };
    const namedPresets = [
      {
        name: '均线 × RSI',
        code: '周期 = 120\n阈值 = 40\n买入: CLOSE > MA(周期) 且 RSI(14) < 阈值\n卖出: CLOSE < MA(周期) 或 RSI(14) > 70',
      },
      {
        name: '双均线交叉',
        code: '短期 = 20\n长期 = 60\n快线 = EMA(短期)\n慢线 = EMA(长期)\n买入: 上穿(快线, 慢线)\n卖出: 下穿(快线, 慢线)',
      },
      { name: 'VIX 高低阈值', code: QLCatalog.templates[1].code },
      {
        name: '均线 × RSI × 止损',
        code: '周期 = 100\n低阈 = 35\n高阈 = 65\n止损 = 8%\n买入: CLOSE > MA(周期) 且 RSI(14) < 低阈\n卖出: RSI(14) > 高阈 或 PNL <= -止损',
      },
      {
        name: '回调与跟踪止损',
        code: '均值期 = 100\n回调线 = 35\n回撤线 = 8%\n买入: CLOSE > MA(均值期) 且 RSI(14) <= 回调线\n卖出: TRAIL <= -回撤线 或 RSI(14) > 72',
      },
      {
        name: '价格通道突破',
        code: '突破期 = 50\n退出期 = 20\n买入: CLOSE > REF(HHV(HIGH, 突破期), 1)\n卖出: CLOSE < REF(LLV(LOW, 退出期), 1)',
      },
    ];
    const presets = {
      周期: [20, 240, 20],
      阈值: [25, 60, 5],
      短期: [5, 35, 5],
      长期: [40, 200, 10],
      高位: [22, 40, 2],
      低位: [12, 21, 1],
      低阈: [25, 45, 5],
      高阈: [55, 75, 5],
      止损: ['4%', '12%', '2%'],
      均值期: [40, 200, 20],
      回调线: [25, 45, 5],
      回撤线: ['4%', '16%', '2%'],
      突破期: [20, 120, 10],
      退出期: [5, 40, 5],
    };
    const library = {
      buy: [
        ['站上均线', 'CLOSE > MA(100)'],
        ['短期动量', 'EMA(10) > EMA(30)'],
        ['RSI 回调', 'RSI(14) < 40'],
        ['放量', 'VOL > VMA(20)'],
        ['突破前高', 'CLOSE > REF(HHV(20), 1)'],
        ['VIX 高位', 'VIX > 25'],
        ['MACD 向上', 'DIF() > DEA()'],
        ['布林下轨', 'CLOSE < BOLL_LOW(20, 2)'],
      ],
      sell: [
        ['跌破均线', 'CLOSE < MA(100)'],
        ['RSI 高位', 'RSI(14) > 70'],
        ['跟踪止损', 'TRAIL <= -8%'],
        ['持仓期限', 'BARS >= 30'],
        ['止盈条件', 'PNL >= 15%'],
        ['VIX 回落', 'VIX < 18'],
        ['MACD 向下', 'DIF() < DEA()'],
        ['跌破前低', 'CLOSE < REF(LLV(10), 1)'],
      ],
    };
    let ctx,
      sourceDraft = null,
      mode = 'grid',
      baseWindow,
      sources,
      filters,
      paramFields = [],
      spec = null;
    let active = null,
      record = null,
      results = {},
      ranking = 'total',
      view = 'rank',
      choice = null;
    let refreshTimer = 0,
      lastInput = 0,
      showReport = false,
      activeKey = '',
      threads = 'auto';
    const cfg = () => ctx.cfg,
      market = () => ctx.market;
    const same = (a, b) =>
      !!(a && b && a.market.fields === b.market.fields && JSON.stringify(a.cfg) === JSON.stringify(b.cfg));
    const sameForm = (a, b) =>
      same(a, b) && a.selected === b.selected && JSON.stringify(a.groups) === JSON.stringify(b.groups);
    const dates = (pair, short = false) =>
      pair ? pair.map((i) => market().dates[i].slice(0, short ? 10 : 16)).join(' → ') : '未留出';
    function makeFilters(side) {
      const parts = [];
      for (const row of ctx.all.filter((x) => x.out.plan)) {
        try {
          parts.push({ name: row.short || row.name, expr: A.expression(row.out.plan[side]), built: false });
        } catch {
          /* Very long rules are still available to the parameter search. */
        }
      }
      return [...parts, ...library[side].map(([name, expr]) => ({ name, expr, built: true }))];
    }
    function filterPane(side) {
      const buy = side === 'buy',
        name = buy ? '买入' : '卖出',
        kind = buy ? 'AND' : 'OR';
      let checked = 0;
      const items = filters[side].map((x, i) => {
        const on = x.built && ++checked <= 3;
        return `<label class="lrFilter"><input type="checkbox" value="${i}" data-side="${side}" id="lr${side}${i}" ${on ? 'checked' : ''}><span><b>${h(x.name)}</b>${!x.built ? badge('工作台', 'chip') : ''}<code>${h(x.expr)}</code></span></label>`;
      });
      return (
        `<details class="lrFilters" ${buy ? 'open' : ''}><summary>${name}条件 <span id="lrCount${side}" class="badge"></span></summary>` +
        pair(
          field(
            '单组最多',
            select(
              'lrDepth' + side,
              [1, 2, 3, 4].map((k) => [k, k + ' 条']),
              2,
              name + '组上限',
            ),
          ),
          field(
            '组内逻辑',
            select(
              'lrOp' + side,
              [
                ['AND', '同时满足'],
                ['OR', '任一满足'],
              ],
              kind,
              name + '连接方式',
            ),
          ),
        ) +
        `<div class="lrFilterList">${items.join('')}</div>` +
        field(
          '自定义' + name + '条件，每行一条',
          textArea(
            'lrCustom' + side,
            '自定义' + name + '条件',
            '',
            `rows="2" placeholder="${buy ? '如 ADX(14) > 25' : '如 PNL < -5%'}"`,
          ),
        ) +
        '</details>'
      );
    }

    function buildForm() {
      baseWindow = E.range(market(), cfg());
      const n = baseWindow.n,
        selected = ctx.all.find((x) => x.id === ctx.selected);
      paramFields = [];
      sources = [
        ...(sourceDraft ? [{ ...sourceDraft, id: 'draft', tag: '草稿' }] : []),
        ...ctx.groups.map((x) => ({ ...x, tag: '工作台', id: 'g.' + x.id })),
        ...namedPresets.map((x, i) => ({ ...x, id: 'p.' + i, tag: '示例' })),
      ];
      const first = sourceDraft ? 'draft' : selected?.gid ? 'g.' + selected.gid : 'p.0';
      filters = { buy: makeFilters('buy'), sell: makeFilters('sell') };
      const train = Math.max(2, Math.floor(n * 0.5)),
        test = Math.max(2, Math.floor(n * 0.125));
      form.innerHTML = `
    <div id="lrWalkSource">${field(
      '滚动搜索对象',
      select(
        'lrSearch',
        [
          ['grid', '参数范围'],
          ['combo', '买卖条件组合'],
        ],
        'grid',
        '滚动搜索对象',
      ),
    )}</div>
    <div id="lrGridPane">
      ${title('策略规则', '<button class="link" id="lrPreset" title="使用均线与 RSI 双参数示例">试用双参数示例</button>')}
      ${select(
        'lrSource',
        sources.map((x) => [x.id, x.tag + ' · ' + x.name]),
        first,
        '研究规则来源',
        'lrWide',
      )}
      ${textArea('lrCode', '研究规则', '', `rows="5" wrap="soft" placeholder="N = 200&#10;买入: CLOSE > MA(N)&#10;卖出: CLOSE < MA(N)"`)}
      ${title('参数范围', '<button class="link" id="lrExtract">提取公式中的数字</button>')}
      <div id="lrRanges"></div>
      <div id="lrAxes"></div>
    </div>
    <div id="lrComboPane">
      ${title('组合条件')}
      ${note('从勾选的条件中取 1 条到指定上限，分别生成买卖组，再逐对回测。')}
      ${filterPane('buy') + filterPane('sell')}
    </div>
    <div id="lrTrainPane">
      ${title('评估设置')}
      ${pair(field('训练排名', select('lrMetric', Object.entries(metricText), 'total', '训练排名依据')), number('lrMin', '至少成交（笔）', 1, 'min="0"'))}
      <div id="lrHoldoutPane">${field(
        '留作样本外的末段',
        select(
          'lrHoldout',
          [
            [30, '后 30% · 推荐'],
            [20, '后 20%'],
            [40, '后 40%'],
            [50, '后 50%'],
            [0, '不留出 · 全区间搜索'],
          ],
          n >= 5 ? 30 : 0,
          '样本外比例',
        ),
      )}</div>
      <div id="lrWalkPane">
        ${pair(number('lrTrain', '训练长度（根）', train), number('lrTest', '每次验证（根）', test))}
        ${field(
          '训练窗口',
          select(
            'lrExpand',
            [
              ['fixed', '固定长度向前滚动'],
              ['grow', '固定起点逐轮扩展'],
            ],
            'fixed',
            '训练窗口',
          ),
        )}
      </div>
    </div>
    <div id="lrMcPane">
      ${title('模拟对象')}
      ${field(
        '历史净收益来源',
        select(
          'lrReturnSource',
          ctx.all.map((x) => [x.id, x.name]),
          ctx.selected,
          '模拟策略',
        ),
      )}
      ${title('抽样设置')}
      ${pair(number('lrPaths', '模拟路径（条）', 10000), number('lrHorizon', '路径长度（根）', Math.min(n, market().scale)))}
      ${pair(number('lrBlock', '区块长度（根）', Math.min(5, n)), number('lrSeed', '随机种子', 2026))}
      ${number('lrLoss', '回撤警戒线（%）', 20)}
      <div class="lrQuick"><button class="btn sm" data-paths="10000">1 万条</button><button class="btn sm" data-paths="50000">5 万条</button><button class="btn sm" data-paths="100000">10 万条</button></div>
      ${note('按固定长度循环抽取连续净收益。区块长度填 1 即逐根独立抽样。使用相同的行情、策略、参数和种子可以复现。')}
    </div>
    <div class="lrPrefs"><button id="lrRemember" class="link">${icon('save')}记住设置</button><button class="link" id="lrRecall">载入设置</button><button class="link" id="lrReset">重置</button></div>
    <div id="lrPrefNote" role="status"></div>`;
      fromSource();
    }
    const source = () => sources.find((s) => s.id === val('lrSource')) || sources[0];
    function fromSource() {
      $('lrCode').value = source().code;
      paramFields = [];
      rebuildInputs(true);
    }
    function defaultRange(d, initial) {
      let preset = null;
      if (initial && !d.batch) {
        if (source().tag === '示例') preset = presets[d.name];
        else if (d.id === 'N' && d.list === '200') preset = [20, 300, 10];
        else if ((d.name === '高位' || d.name === '低位') && source().code === QLCatalog.templates[1].code)
          preset = presets[d.name];
      }
      const [start, end, step] = preset || [
        d.list.split(',')[0],
        d.list.split(',').at(-1).trim(),
        d.list.includes('%') ? '1%' : 1,
      ];
      return { ...d, type: preset ? 'range' : 'list', start, end, step };
    }
    function readInputs() {
      const result = Object.create(null);
      paramFields.forEach((d, i) => {
        const value = (what) => val('lr' + what + i);
        result[d.id] = {
          type: value('Type'),
          start: value('From'),
          end: value('To'),
          step: value('Step'),
          list: value('List'),
          original: d.list,
        };
      });
      return result;
    }
    function rebuildInputs(initial = false, saved = null) {
      const prev = saved || readInputs();
      let defs = [];
      try {
        defs = A.inputs(val('lrCode'));
      } catch {}
      paramFields = defs;
      $('lrRanges').innerHTML =
        defs
          .map((d, i) => {
            const obj = prev[d.id]?.original === d.list ? prev[d.id] : defaultRange(d, initial);
            const fieldInput = (key, label, v) => txt('lr' + key + i, d.name + label, v, 'maxlength="2000"');
            return `<section class="lrRange">
        <div class="lrName"><b title="${h(d.name)}">${h(d.name)}</b><span id="lrSize${i}"></span>${select(
          'lrType' + i,
          [
            ['range', '起止与步长'],
            ['list', '指定值'],
          ],
          obj.type,
          d.name + '取值方式',
          'lrType',
        )}</div>
        <div id="lrEqual${i}" class="lrTriple">${field('起点', fieldInput('From', '起点', obj.start))}${field('终点', fieldInput('To', '终点', obj.end))}${field('步长', fieldInput('Step', '步长', obj.step))}</div>
        <div id="lrValues${i}">${fieldInput('List', '指定值', obj.list)}${note('填单个数值可固定，多个数值用逗号分隔。')}</div>
      </section>`;
          })
          .join('') ||
        note('可直接验证这条规则。要搜索多个参数，请提取数字，或定义 N = 20 并在公式中使用 N。');
      const varying = defs.length > 2 ? defs.map((d) => [d.id, d.name]) : [];
      const ids = defs.map((d) => d.id);
      const prevX = !initial && ids.includes($('lrX')?.value) ? $('lrX').value : ids[0];
      const prevY =
        !initial && ids.includes($('lrY')?.value) && $('lrY').value !== prevX
          ? $('lrY').value
          : ids.find((id) => id !== prevX);
      $('lrAxes').innerHTML = varying.length
        ? pair(
            field('热图横轴', select('lrX', varying, prevX || defs[0].id, '热图横轴')),
            field('热图纵轴', select('lrY', varying, prevY || defs[1].id, '热图纵轴')),
          )
        : '';
      syncRanges();
    }
    function syncRanges() {
      const p = readInputs();
      paramFields.forEach((d, i) => {
        const row = p[d.id],
          range = row.type === 'range';
        $('lrEqual' + i).hidden = !range;
        $('lrValues' + i).hidden = range;
        try {
          $('lrSize' + i).textContent = num(A.valuesOf(row).length) + ' 个值';
        } catch {
          $('lrSize' + i).textContent = '待检查';
        }
      });
    }

    function initThreads() {
      const max = QLPool.maximum;
      const options = [...new Set([1, 2, 4, 6, 8, 12, 16, 20, 24, 28, 32, max])]
        .filter((n) => n <= max)
        .sort((a, b) => a - b);
      const def = Math.min(8, Math.max(1, max - 1));
      $('labThreads').innerHTML =
        `<option value="auto">自动 · ${def}</option>` +
        options.map((n) => `<option value="${n}">${n} 线程</option>`).join('');
      $('labThreads').title = `系统报告 ${max} 个逻辑处理器，实际线程数不超过任务数`;
      $('labThreads').value = threads;
      return def;
    }
    const autoCount = initThreads();
    const width = () => (val('labThreads') === 'auto' ? autoCount : Number(val('labThreads')));
    const isCombo = () => mode === 'combo' || (mode === 'walk' && val('lrSearch') === 'combo');
    function modeFields() {
      $('lrWalkSource').hidden = mode !== 'walk';
      $('lrGridPane').hidden = mode === 'mc' || isCombo();
      $('lrComboPane').hidden = !isCombo();
      $('lrMcPane').hidden = mode !== 'mc';
      $('lrTrainPane').hidden = mode === 'mc';
      $('lrHoldoutPane').hidden = mode === 'walk';
      $('lrWalkPane').hidden = mode !== 'walk';
      for (const b of dialog.querySelectorAll('[data-lmode]'))
        b.setAttribute('aria-pressed', String(mode === b.dataset.lmode));
      $('labStart').querySelector('span').textContent = verbs[mode];
      dialog.querySelector('.labPanel').scrollTop = 0;
    }
    function chooseFilters(side) {
      const selected = [...form.querySelectorAll(`[data-side="${side}"]:checked`)].map(
        (b) => filters[side][+b.value],
      );
      const extra = val('lrCustom' + side)
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const items = [...selected, ...extra.map((expr, i) => ({ name: '自定' + (i + 1), expr }))];
      $('lrCount' + side).textContent = items.length + ' 条';
      return items;
    }
    const mcSource = () => ctx.all.find((x) => x.id === val('lrReturnSource')) || ctx.all[0];
    function specification() {
      if (mode === 'mc')
        return A.prepare(market(), cfg(), {
          mode,
          returns: mcSource().out.returns,
          count: val('lrPaths'),
          horizon: val('lrHorizon'),
          block: val('lrBlock'),
          seed: val('lrSeed'),
          limit: val('lrLoss'),
        });
      const combo = isCombo();
      const space = combo
        ? A.makeCombo({
            buys: chooseFilters('buy'),
            sells: chooseFilters('sell'),
            buyDepth: val('lrDepthbuy'),
            sellDepth: val('lrDepthsell'),
            buyOp: val('lrOpbuy'),
            sellOp: val('lrOpsell'),
          })
        : A.makeGrid(val('lrCode'), readInputs());
      const axes = combo ? [] : [$('lrX')?.value, $('lrY')?.value];
      if (axes[0] && axes[0] === axes[1]) throw new Error('请为热图选择两个不同的参数');
      return A.prepare(market(), cfg(), {
        mode,
        metric: val('lrMetric'),
        minFills: val('lrMin'),
        holdout: val('lrHoldout'),
        train: val('lrTrain'),
        test: val('lrTest'),
        expanding: val('lrExpand') === 'grow',
        space,
        axes,
      });
    }

    let savedMeta = null,
      saving = false,
      restored = false;
    async function readMeta() {
      try {
        savedMeta = await QLPool.stash('meta');
      } catch {
        savedMeta = null;
      }
      if (ctx && dialog.open) contextBar();
    }
    function mark() {
      if (saving || !active || pool.status !== 'paused') return;
      if (savedMeta) {
        modal(
          '替换已保存的进度？',
          `<p>本机只保留一个进度存档。将替换 ${h(savedMeta.label)} 的存档，不影响普通工作台方案。</p>`,
          '<button class="btn" data-do="closeModal">取消</button><button class="btn primary" id="lrReplacePoint">替换进度</button>',
        );
        $('lrReplacePoint').onclick = () => {
          $('modal').close();
          writePoint();
        };
      } else writePoint();
    }
    async function writePoint() {
      if (saving || !active || pool.status !== 'paused') return;
      saving = true;
      $('labCheckpoint').disabled = true;
      $('labPause').disabled = true;
      $('labThreads').disabled = true;
      $('labStop').disabled = true;
      $('labCheckpoint').textContent = '保存中';
      try {
        const progress = pool.checkpoint();
        const meta = {
          schema: 1,
          label: cfg().symbol + ' · ' + modeText[mode],
          done: progress.completed,
          total: progress.total,
          at: Date.now(),
        };
        const items = ctx.all.map(({ id, gid, name, short, out }) => ({
          id,
          gid,
          name,
          short,
          code: out.plan?.code || null,
        }));
        const current = {
          cfg: cfg(),
          market: { ...A.compactMarket(market()), missing: market().missing },
          groups: ctx.groups,
          selected: ctx.selected,
          items,
        };
        const saved = {
          meta,
          progress,
          current,
          prefs: readPrefs(),
          draft: sourceDraft,
          code: active.code,
          name: active.name,
          spec: active.spec,
        };
        await QLPool.stash('write', saved);
        savedMeta = meta;
        $('labCheckpoint').textContent = '已保存';
        $('labCheckpoint').disabled = true;
        $('lrLive').innerHTML = '<b>已保存进度和行情</b><span>重启后在研究面板上方点「恢复进度」。</span>';
      } catch (e) {
        $('labCheckpoint').disabled = false;
        $('labCheckpoint').textContent = '重试保存';
        noteError('本机保存失败 · ' + e.message);
      } finally {
        saving = false;
        $('labPause').disabled = false;
        $('labThreads').disabled = false;
        $('labStop').disabled = false;
      }
    }
    function restorePrompt() {
      if (!savedMeta || pool.active) return;
      const m = savedMeta;
      modal(
        '恢复进度',
        `<p><b>${h(m.label)}</b>　已计算 ${num(m.done)} / ${num(m.total)} 次</p>
      <p>${h(new Date(m.at).toLocaleString('zh-CN'))} 保存。载入后处于暂停状态，使用存档内的行情和设置。可以点击「继续」接着计算。</p>
      <p>将切换当前研究面板，未导出的研究结果会被清空。工作台中的策略和设置不受影响。</p>`,
        '<button class="subtle danger" id="lrForgetPoint">删除存档</button><span class="push"></span><button class="btn" data-do="closeModal">取消</button><button class="btn primary" id="lrReadPoint">载入进度</button>',
      );
      $('lrReadPoint').onclick = async () => {
        try {
          $('lrReadPoint').disabled = true;
          const doc = await QLPool.stash('saved');
          if (!doc || doc.meta.schema !== 1 || doc.meta.at !== m.at)
            throw new Error('进度存档已变化，请重新打开研究面板。');
          const c = doc.current;
          if (!c?.market?.dates || c.market.dates.length !== c.market.length || c.items.length > 22)
            throw new Error('无法读取该存档的行情');
          const restoredAll = c.items.map((x) => ({
            ...x,
            out: E.simulate(c.market, c.cfg, x.code ? R.compile(x.code)[0] : null),
          }));
          clearTimeout(refreshTimer);
          ctx = { market: c.market, cfg: c.cfg, selected: c.selected, groups: c.groups, all: restoredAll };
          sourceDraft = doc.draft;
          results = {};
          record = null;
          choice = null;
          lastInput = 0;
          restored = true;
          buildForm();
          restorePrefs(doc.prefs);
          if (!spec || activeKey !== keyOf(doc.spec)) throw new Error('保存时的规则或参数与现有版本不匹配');
          sourceDraft = doc.draft;
          active = { name: doc.name, key: activeKey, spec: doc.spec, code: doc.code };
          lock(true);
          $('modal').close();
          $('labChoice').innerHTML = '<div class="lrRuntime" id="lrLive"></div>';
          pool.run(doc.spec, market(), width(), progress, doc.progress);
          contextBar();
        } catch (e) {
          active = null;
          lock(false);
          initialize(null, 'grid');
          modal('未载入进度', '<p>' + h(e.message) + '</p>');
        }
      };
      $('lrForgetPoint').onclick = () => {
        modal(
          '删除保存的计算进度？',
          '<p>仅清除这份研究存档，已保存的策略和行情缓存仍会保留。</p>',
          '<button class="btn" data-do="closeModal">取消</button><button class="btn danger" id="lrForgetYes">确认删除</button>',
        );
        $('lrForgetYes').onclick = async () => {
          try {
            await QLPool.stash('forget');
            savedMeta = null;
            $('modal').close();
            contextBar();
          } catch (e) {
            modal('删除失败', '<p>' + h(e.message) + '</p>');
          }
        };
      };
    }
    const keyOf = (s) =>
      JSON.stringify(s, (k, v) => (k === 'returns' ? [val('lrReturnSource'), mcSource().out.plan?.code] : v));
    function completedText(p, s) {
      if (s.mc) return '已完成 · ' + num(s.count) + ' 条路径';
      const repeat = p.done - s.count;
      const count =
        s.mode === 'walk'
          ? num(s.windows.length) + ' 轮 · ' + num(s.count) + ' 次训练'
          : num(s.count) + ' 组';
      return '已完成 · ' + count + (repeat ? ' · 复验 ' + num(repeat) + ' 组' : '');
    }
    function contextBar() {
      const c = cfg(),
        w = baseWindow;
      const old = !same(ctx, context());
      $('labContext').innerHTML =
        `<b>${h(c.symbol)} · ${market().hourly ? (c.symbol === 'BTC' ? '1 小时 · UTC' : '1 小时 · 纽约') : '日线'}</b>
      <span>${h(c.start)} → ${h(c.end)}</span><span>${num(w.n)} 根</span>
      <span>${dollar(c.capital)}</span><span>手续费 ${c.fee}% · 滑点 ${c.slip}%${c.symbol !== 'BTC' && c.dividends ? ' · 分红再投' : ''}</span>
      ${w.gaps.length ? badge('缺 ' + w.gaps.length + ' 根', 'chip warn') : ''}
      <div class="push"></div>${savedMeta && !pool.active && !sourceDraft ? '<button class="link" id="lrLoadPoint">恢复进度</button>' : ''}${old ? badge('使用开始时的快照', 'chip warn') + '<button class="link" id="lrSync">载入当前工作台</button>' : '<span>沿用工作台设置</span>'}`;
      if ($('lrSync')) $('lrSync').disabled = pool.active;
    }
    function subperiods(w) {
      const line = (title, pair, c) => {
        const n = pair[1] - pair[0] + 1;
        return `<div class="lrPeriod">${lg(title, c)}<b>${h(dates(pair))}</b><span>${num(n)} 根</span></div>`;
      };
      return `<div class="lrPeriods">${line(w.test ? '训练' : '全部', w.train, 'var(--green)')}${w.test ? line('样本外', w.test, 'var(--blue)') : ''}</div>`;
    }
    const legend = (items) => `<div class="lrLegends">${items.map(([a, b]) => lg(a, b)).join('')}</div>`;
    const toolTitle = (title, other = '') => `<h3>${title}</h3><div class="push"></div>${other}`;
    const learn = (name, s) => `<div class="lrLearn">${icon('info')}<div><b>${name}</b>${s}</div></div>`;
    function preview() {
      const w = baseWindow,
        N = w.n,
        count = spec.count,
        threads = Math.min(width(), count);
      const start = $('labStart');
      start.disabled = false;
      $('labTiming').textContent = `${threads} 个工作线程 · 本机计算`;
      $('labProgress').value = 0;
      $('labStatus').textContent =
        (mode === 'mc' ? num(count) + ' 条模拟路径' : num(count) + ' 次训练回测') + ' · 就绪';
      $('labChoice').innerHTML = '';
      if (mode === 'mc') {
        const src = mcSource(),
          o = src.out,
          s = spec.mc;
        cards([
          ['模拟路径', num(count) + ' 条'],
          ['每条长度', num(s.horizon) + ' 根'],
          ['历史收益', signed(o.stats.total)],
          ['历史最大回撤', signed(o.stats.maxDD)],
        ]);
        $('labTools').innerHTML = toolTitle('历史收益 · ' + h(src.name), badge('抽样来源'));
        panel.innerHTML =
          charts.preview(
            o.equity.map((v) => v / cfg().capital - 1),
            w.dates,
            1,
            '策略',
          ) +
          subperiods({ train: [w.first, w.last] }) +
          learn(
            '如何解读',
            `从这段策略净收益中，每次抽取 ${s.block} 根连续数据，拼出 ${num(count)} 条路径。模拟结果展示收益分布和触及回撤线的比例。${o.stats.fills ? '' : '这条策略没有成交，模拟收益将为零。'}`,
          );
      } else if (mode === 'walk') {
        const s = spec.windows[0],
          total = spec.windows.length;
        cards([
          ['每轮候选', num(spec.space.count) + ' 组'],
          ['验证轮次', num(total) + ' 轮'],
          ['首轮训练', num(s.train[1] - s.train[0] + 1) + ' 根'],
          ['样本外合计', num((s.test[1] - s.test[0] + 1) * total) + ' 根'],
        ]);
        $('labTools').innerHTML = toolTitle(
          '滚动验证时间轴',
          legend([
            ['训练', 'var(--green)'],
            ['样本外', 'var(--blue)'],
          ]),
        );
        panel.innerHTML =
          charts.timeline(spec.windows, market().dates) +
          subperiods(s) +
          learn(
            '每轮独立选参',
            `上方列出首轮日期。每轮按${metricText[spec.metric]}选出一组，再用后续数据验证。各轮验证段互不重叠，资金与仓位重置。${s.train[0] > w.first ? '开头 ' + (s.train[0] - w.first) + ' 根只作预热，末轮对齐区间终点。' : ''}`,
          );
      } else {
        const s = spec.windows[0],
          train = s.train[1] - s.train[0] + 1;
        const grid = spec.space,
          extra =
            grid.kind === 'combo'
              ? `${num(grid.axes[0].size)} 个买入组 × ${num(grid.axes[1].size)} 个卖出组`
              : grid.axes
                  .filter((a) => a.size > 1)
                  .map((a) => `${h(a.name)} × ${num(a.size)}`)
                  .join('　') || '固定参数';
        cards([
          ['候选组合', num(grid.count) + ' 组'],
          ['训练区间', num(train) + ' 根'],
          ['样本外', s.test ? num(N - train) + ' 根' : '未留出'],
          ['排名依据', metricText[spec.metric]],
        ]);
        $('labTools').innerHTML = toolTitle('区间预览', lg('长期持有收益', 'var(--green)'));
        const values = ctx.all[0].out.equity.slice(0, train).map((v) => v / cfg().capital - 1);
        panel.innerHTML =
          charts.preview(values, w.dates.slice(0, train), train / N) +
          subperiods(s) +
          learn(
            '搜索范围',
            extra +
              '。' +
              (s.test
                ? '只用训练段排名。每个榜单前 100 组再独立计算样本外结果。'
                : '使用全部数据选参，未留独立验证期。') +
              (grid.count === 1 ? ' 如需对比不同取值，请调整左侧范围。' : ''),
          );
      }
      if (count >= 1000000 || (spec.mc && spec.mc.horizon * count > 1e9))
        $('labStatus').textContent += ' · 大任务，可暂停';
    }

    const percent = (n, d) => (d ? pct(n / d, false, 1) : '—');
    const showMetric = (r, key) => (!r ? '—' : key === 'sharpe' ? fmt(r[key], 2) : pct(r[key]));
    const rawMetric = (x, key, d = 1) =>
      key === 'sharpe' ? fmt(x, 2) : pct(x, false, x !== 0 && Math.abs(x) < 0.0005 ? 3 : d);
    const valid = (rec, id, fold = 0) => rec.out.validation.get(fold + ':' + id);
    const csvButton = () =>
      `<button class="btn sm" id="lrCSV" title="导出本次研究 CSV">${icon('download')}CSV</button>`;
    const pickMetric = () =>
      select('lrRank', Object.entries(metricText), ranking, '切换训练排行榜', 'lrSort');
    function summaryHints(rec) {
      const { out: o, spec: s } = rec;
      const details = [];
      if (o.invalid)
        details.push(`${num(o.invalid)} 组无效${o.firstError ? '（' + h(o.firstError.reason) + '）' : ''}`);
      if (o.rejected) details.push(`${num(o.rejected)} 组未达到成交门槛`);
      if ((s.mode === 'walk' ? s.metric : ranking) === 'sharpe' && o.missing)
        details.push(`${num(o.missing)} 组无有效夏普值`);
      if (o.validationErrors) details.push(`${num(o.validationErrors)} 组样本外计算失败`);
      return details.length ? `<div class="lrWarn">${details.join(' · ')}</div>` : '';
    }
    function resultTools(rec) {
      const choices = [['rank', '排行榜']];
      if (rec.out.heat) choices.push(['heat', '参数热力图']);
      return segment(choices, view, 'lview') + '<div class="push"></div>' + pickMetric() + csvButton();
    }
    function bestCards(rec) {
      const r = rec.out.ranks[ranking][0];
      const v = r && valid(rec, r.id);
      cards([
        ['符合条件', num(rec.out.eligible[ranking]) + ' 组'],
        [ranking === 'total' ? '首名训练收益' : '首名 · ' + metricText[ranking], showMetric(r, ranking)],
        [
          ranking === 'maxDD' ? '训练收益' : '训练最大回撤',
          signed(r?.[ranking === 'maxDD' ? 'total' : 'maxDD']),
        ],
        rec.spec.windows[0].test ? ['样本外收益', signed(v?.total)] : ['成交笔数', r ? num(r.fills) : '—'],
      ]);
    }
    function rankingTable(rec) {
      const { spec: s, out: o } = rec,
        ranked = o.ranks[ranking],
        holdout = s.windows[0].test;
      if (!ranked.length)
        return learn(
          '当前榜单没有可选结果',
          ranking === 'sharpe'
            ? '夏普比率需要至少 30 根 K 线和有效收益波动。可以切换到总收益率查看。'
            : '检查参数范围和规则，或降低最少成交笔数。',
        );
      const heads = [
        ['total', '训练收益'],
        ['maxDD', '最大回撤'],
        ['sharpe', '夏普'],
      ];
      const rows = ranked
        .map((r, k) => {
          const v = valid(rec, r.id),
            label = A.label(s.space, r.id);
          return `<tr class="clickable ${choice?.id === r.id ? 'selected' : ''}" data-result="${r.id}">
        <td><span class="lrNumber">${k + 1}</span></td><td><button class="lrParam" title="${h(label)}">${h(label)}</button></td>
        <td class="${ranking === 'total' ? 'bold' : ''}">${signed(r.total)}</td><td>${pct(r.maxDD, false)}</td><td>${fmt(r.sharpe, 2)}</td>
        <td>${num(r.fills)}</td>${holdout ? `<td class="lrTest">${signed(v?.total)}</td><td class="lrTest">${pct(v?.maxDD, false)}</td>` : `<td>${pct(r.exposure, false, 1)}</td>`}</tr>`;
        })
        .join('');
      return (
        `<table class="lrTable" aria-label="训练排行榜"><thead><tr><th>#</th><th>${s.space.kind === 'combo' ? '条件组合' : '参数组合'}</th>` +
        heads
          .map(
            ([key, name]) =>
              `<th><button data-rank="${key}" class="${ranking === key ? 'sorted' : ''}">${name}${ranking === key ? ' ↓' : ''}</button></th>`,
          )
          .join('') +
        `<th>成交</th>${holdout ? '<th class="lrTest">样本外收益</th><th class="lrTest">样本外回撤</th>' : '<th>持仓占比</th>'}</tr></thead><tbody>${rows}</tbody></table>`
      );
    }
    function heatColor(v, lo, hi, mid) {
      const spread = v >= mid ? hi - mid : mid - lo;
      const t = spread ? Math.min(1, Math.max(0, Math.abs((v - mid) / spread))) : 0;
      const { labLow, labMid, labHigh } = QLView.palette();
      const channels = (hex) =>
        hex
          .slice(1)
          .match(/../g)
          .map((x) => parseInt(x, 16));
      const destination = channels(v >= mid ? labHigh : labLow);
      const rgb = channels(labMid).map((x, i) => Math.round(x + (destination[i] - x) * t));
      // Pick the text colour from the actual tile, including mid-tones on paper.
      const [r, g, b] = rgb.map((v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      const ink = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#090f11' : '#fffefb';
      return 'background:rgb(' + rgb.join(',') + ');color:' + ink;
    }
    function heatMap(rec) {
      const { heat } = rec.out,
        space = rec.spec.space;
      const bins = heat.bins.map((b) => b[ranking]);
      const values = bins.map((b) => (b.n ? b.sum / b.n : null));
      const present = values.filter(Number.isFinite);
      if (!present.length) return learn('没有可用的热力值', '请切换指标或检查左侧的成交门槛。');
      const lo = Math.min(...present),
        hi = Math.max(...present),
        mid = Math.max(lo, Math.min(0, hi));
      const stops =
        hi === lo
          ? 'var(--labMid)'
          : lo >= 0
            ? 'linear-gradient(90deg,var(--labMid),var(--labHigh))'
            : hi <= 0
              ? 'linear-gradient(90deg,var(--labLow),var(--labMid))'
              : 'linear-gradient(90deg,var(--labLow),var(--labMid) ' +
                (-lo / (hi - lo)) * 100 +
                '%,var(--labHigh))';
      const { x, y, cols, rows } = heat;
      const title = (axis, i, n) => A.heatLabel(axis, i, n);
      function cell(col, row = 0) {
        const i = row * cols + col,
          b = bins[i],
          v = values[i];
        const xTag = title(x, col, cols),
          yTag = title(y, row, rows);
        const name = `${x.name} ${xTag}` + (y ? ` · ${y.name} ${yTag}` : '');
        const tip =
          name +
          (b.n
            ? ` · ${b.n} 组 · 均值 ${showMetric({ [ranking]: v }, ranking)} · 优选 ${A.label(space, b.best.id)}`
            : ' · 无符合条件的结果');
        return `<button class="lrTile ${b.best && choice?.id === b.best.id ? 'current' : ''}" ${b.best ? `style="${heatColor(v, lo, hi, mid)}" data-cell="${i}"` : 'disabled'} title="${h(tip)}" aria-label="${h(tip)}" data-hint="${h(tip)}">${y ? '' : '<small>' + h(xTag) + '</small>'}${b.n ? rawMetric(v, ranking) : '—'}</button>`;
      }
      let matrix;
      if (y) {
        let tiles = '<em>↓ / →</em>';
        for (let i = 0; i < cols; i++) tiles += `<b>${h(title(x, i, cols))}</b>`;
        for (let j = 0; j < rows; j++) {
          tiles += `<b>${h(title(y, j, rows))}</b>`;
          for (let i = 0; i < cols; i++) tiles += cell(i, j);
        }
        matrix = `<div class="lrMatrix" style="grid-template-columns:minmax(50px,auto) repeat(${cols},minmax(50px,1fr))">${tiles}</div>`;
      } else {
        matrix = `<div class="lrStrip">${Array.from({ length: cols }, (_, i) => cell(i)).join('')}</div>`;
      }
      const binned = x.size > cols || y?.size > rows || heat.extra;
      return `<div class="lrHeat">
      <div class="lrScale"><strong>${h(x.name)} → ${y ? '　' + h(y.name) + ' ↓' : ''}</strong><div class="push"></div>${rawMetric(lo, ranking)}<span style="background:${stops}"></span>${rawMetric(hi, ranking)}</div>
      <div class="lrHeatScroll">${matrix}</div>
      <div id="lrHeatInfo" class="lrNote">绿为正，红为负。${binned ? '每格为组内均值，点击查看该格最优组合。' : '每格为训练段的' + metricText[ranking] + '。'}${space.kind === 'combo' ? '编号对应条件组，可点格子看组合。' : ''}</div></div>`;
    }

    function walkRows(rec) {
      if (rec.walkRows) return rec.walkRows;
      rec.walkRows = rec.out.folds.map(({ fold, best, valid: count }) => {
        const w = rec.spec.windows[fold],
          test = best && valid(rec, best.id, fold);
        const hold = E.summarize(market(), cfg(), null, E.windowAt(market(), ...w.test));
        return { fold, best, count, test, hold, w };
      });
      return rec.walkRows;
    }
    function walkReport(rec) {
      const rows = walkRows(rec),
        played = rows.filter((x) => x.test);
      const sorted = played.map((x) => x.test.total).sort((a, b) => a - b);
      const median = A.quantile(sorted, 0.5);
      cards([
        ['有效验证轮次', played.length + ' / ' + rows.length],
        ['样本外中位收益', signed(median)],
        ['正收益比例', percent(played.filter((r) => r.test.total > 0).length, played.length)],
        ['跑赢持有比例', percent(played.filter((r) => r.test.total > r.hold.total).length, played.length)],
      ]);
      $('labTools').innerHTML = toolTitle(
        '逐轮验证',
        legend([
          ['样本外', 'var(--green)'],
          ['长期持有', 'var(--blue)'],
        ]) + csvButton(),
      );
      const metric = rec.spec.metric;
      const body = rows
        .map(({ best, test, hold, fold, w }) => {
          const label = best ? A.label(rec.spec.space, best.id) : '无符合条件的组合';
          const tip = '训练 ' + dates(w.train) + '  /  验证 ' + dates(w.test);
          return `<tr class="${best ? 'clickable' : ''} ${choice?.fold === fold ? 'selected' : ''}" ${best ? `data-fold="${fold}"` : ''}>
        <td>${fold + 1}</td><td class="lrWindow" title="${h(tip)}"><span>${h(market().dates[w.test[0]])}</span><br>${h(market().dates[w.test[1]])}</td>
        <td>${best ? `<button class="lrParam" title="${h(label)}">${h(label)}</button>` : label}</td><td>${showMetric(best, metric)}</td>
        <td class="lrTest">${signed(test?.total)}</td><td>${pct(test?.maxDD, false)}</td><td>${pct(hold.total)}</td><td>${test ? signed(test.total - hold.total) : '—'}</td></tr>`;
        })
        .join('');
      panel.innerHTML =
        summaryHints(rec) +
        `<div class="lrCompare">${charts.comparison(rows)}</div>` +
        `<table class="lrTable lrWalkTable" aria-label="滚动验证"><thead><tr><th>轮</th><th>样本外起止</th><th>训练选参</th><th>训练${metric === 'maxDD' ? '回撤' : metric === 'total' ? '收益' : '夏普'}</th><th class="lrTest">样本外收益</th><th>验证回撤</th><th>持有收益</th><th>超额</th></tr></thead><tbody>${body}</tbody></table>` +
        note('各轮独立从空仓开始，到期按收盘市值计价。未选出参数的轮次不计入比例。');
    }
    function mcReport(rec) {
      const s = rec.spec.mc,
        report = rec.report;
      const q = report.totals;
      cards([
        ['期末收益中位数', signed(q[2])],
        ['收益第 5 分位', signed(q[0])],
        ['亏损路径占比', pct(report.loss, false)],
        [`回撤 ≥ ${pct(s.limit, false, 1)}`, pct(report.hit, false)],
      ]);
      $('labTools').innerHTML =
        segment(
          [
            ['fan', '模拟区间'],
            ['hist', '收益分布'],
            ['ddHist', '回撤分布'],
          ],
          view,
          'lview',
        ) +
        '<div class="push"></div>' +
        csvButton();
      const fan = view === 'fan';
      const desc = fan
        ? legend([
            ['P5 – P95', 'var(--labBand)'],
            ['P25 – P75', 'var(--labInner)'],
            ['中位数', 'var(--green)'],
          ])
        : '<span>纵轴为路径占比</span>';
      const figure = fan
        ? charts.fan(report, s.horizon, cfg().capital)
        : charts.histogram(report[view], s.count, view === 'hist' ? '收益' : '回撤');
      const funds = q.map((x) => money((1 + x) * cfg().capital));
      panel.innerHTML =
        `<div class="lrMCChart"><div class="lrTitle"><strong>${h(rec.name)}</strong>${desc}</div>${figure}</div>` +
        `<table class="lrTable" aria-label="蒙特卡洛分位数"><thead><tr><th>路径统计</th><th>P5</th><th>P25</th><th>中位数</th><th>P75</th><th>P95</th></tr></thead>
      <tbody>${[
        ['期末收益', q.map((x) => signed(x))],
        ['期末资金', funds],
        ['最大回撤', report.draws.map((x) => pct(x, false))],
      ]
        .map(([name, v]) => `<tr><td>${name}</td>${v.map((x) => `<td>${x}</td>`).join('')}</tr>`)
        .join('')}</tbody></table>` +
        note(
          `分位表和直方图使用全部 ${num(s.count)} 条模拟。${s.count > s.sample ? '区间图使用前 ' + num(s.sample) + ' 条，各点按当期分位绘制。' : ''}各行分别排序，最大回撤越负越深。`,
        );
      $('labChoice').innerHTML =
        `<div class="lrMethod">区块 ${s.block} 根 · 每条路径 ${num(s.horizon)} 根 · 种子 ${s.seed}。历史收益重抽样不代表未来概率。</div>`;
    }
    function setChoice(selected, fold = 0) {
      choice = selected ? { ...selected, fold } : null;
      const rec = record;
      const s = rec.spec;
      for (const row of panel.querySelectorAll('[data-result]'))
        row.classList.toggle('selected', +row.dataset.result === choice?.id);
      for (const row of panel.querySelectorAll('[data-fold]'))
        row.classList.toggle('selected', +row.dataset.fold === choice?.fold);
      for (const b of panel.querySelectorAll('[data-cell]'))
        b.classList.toggle('current', rec.out.heat.bins[+b.dataset.cell][ranking].best.id === choice?.id);
      const area = $('labChoice');
      if (!choice) {
        area.innerHTML = '';
        return;
      }
      const label = A.label(s.space, choice.id);
      const test = valid(rec, choice.id, fold),
        w = s.windows[fold];
      const msg = w.test ? (test ? '样本外 ' + pct(test.total) : '不在验证名单') : '未留样本外';
      const marker = s.mode === 'walk' ? `第 ${fold + 1} 轮 · ` : '';
      area.innerHTML = `<div class="lrPicked"><strong title="${h(label)}">${h(marker + label)}</strong>
      <span>训练 ${pct(choice.total)}　${h(msg)}</span></div>
      <button class="link" id="lrDetail">查看规则</button>
      <button class="link" id="lrSimulate" title="按完整研究区间回测这组参数，然后对它的净收益做蒙特卡洛模拟">模拟此组</button>
      <button class="btn sm" id="lrApply">${icon('plus')}${sourceDraft && !restored ? '填回草稿' : '加入对比'}</button>`;
    }
    function addTrial(name, code) {
      const id = 'research:trial',
        out = E.simulate(market(), cfg(), R.compile(code)[0]);
      ctx = { ...ctx, all: [...ctx.all.filter((r) => r.id !== id), { id, name, out }] };
      const select = $('lrReturnSource');
      select.querySelector('option[value="research:trial"]')?.remove();
      select.add(new Option(name, id));
      select.value = id;
    }
    function simulateSelected() {
      if (!record || !choice || pool.active) return;
      try {
        const s = record.spec;
        addTrial('研究 · ' + A.label(s.space, choice.id), A.formula(s.space, choice.id));
        switchMode('mc');
        $('lrPrefNote').textContent = '已按完整区间回测所选参数。确认抽样设置后点击「开始模拟」。';
      } catch (e) {
        noteError(e.message);
      }
    }
    function showDetail() {
      const s = record.spec,
        r = choice,
        w = s.windows[r.fold],
        test = valid(record, r.id, r.fold);
      const stats = (k, row) =>
        `<tr><td>${k}</td><td>${signed(row?.total)}</td><td>${pct(row?.maxDD, false)}</td><td>${fmt(row?.sharpe)}</td><td>${row ? num(row.fills) : '—'}</td><td>${pct(row?.exposure, false, 1)}</td></tr>`;
      const heading = s.mode === 'walk' ? '第 ' + (r.fold + 1) + ' 轮 · 训练选参' : '参数与规则';
      const baseline = E.summarize(market(), cfg(), null, E.windowAt(market(), ...(w.test || w.train)));
      const table =
        `<div class="tableWrap"><table class="lrTable"><thead><tr><th>分段</th><th>收益</th><th>最大回撤</th><th>夏普</th><th>成交</th><th>持仓占比</th></tr></thead><tbody>` +
        stats(w.test ? '训练期' : '全区间', r) +
        (w.test ? stats('样本外', test) : '') +
        stats(w.test ? '样本外持有' : '长期持有', baseline) +
        '</tbody></table></div>';
      modal(
        heading,
        `<p>${h(A.label(s.space, r.id))}</p><pre class="formula">${h(A.formula(s.space, r.id))}</pre>` +
          subperiods(w) +
          table +
          (w.test && !test ? note('该格优选未入三个训练榜单的前 100 名，未单独计算样本外统计。') : '') +
          note('分段各自从初始资金和空仓开始。加入工作台后会在当前完整区间重新计算。'),
      );
    }

    function renderResult(rec, reset = true) {
      record = rec;
      const { spec: s, out: o } = rec;
      if (reset) {
        view = s.mc ? 'fan' : 'rank';
        ranking = s.metric;
        choice = null;
      }
      showReport = true;
      if (s.mc) mcReport(rec);
      else if (s.mode === 'walk') {
        walkReport(rec);
        const first = o.folds.find((f) => f.best);
        setChoice(first?.best, first?.fold);
      } else {
        bestCards(rec);
        $('labTools').innerHTML = resultTools(rec);
        const msg = s.windows[0].test ? '按训练段排名，样本外单独重算' : '全区间搜索，没有独立样本外';
        const top = o.eligible[ranking] > A.TOP ? ' · 展示前 ' + A.TOP + ' 名' : '';
        panel.innerHTML =
          summaryHints(rec) +
          (view === 'rank' ? rankingTable(rec) : heatMap(rec)) +
          note(msg + top + '。' + h(dates(s.windows[0].train)) + '。');
        setChoice(o.ranks[ranking][0]);
      }
      panel.scrollTo(0, 0);
    }
    function duration(value) {
      if (!Number.isFinite(value)) return '估算中';
      const sec = Math.max(0, value / 1000);
      if (sec < 60) return fmt(sec, sec < 10 ? 2 : 1) + ' 秒';
      if (sec < 3600) return Math.floor(sec / 60) + ' 分 ' + Math.floor(sec % 60) + ' 秒';
      return Math.floor(sec / 3600) + ' 小时 ' + Math.floor((sec % 3600) / 60) + ' 分';
    }
    function lock(running) {
      form.disabled = running;
      $('labThreads').disabled = running;
      for (const b of dialog.querySelectorAll('[data-lmode]'))
        b.disabled = running && b.dataset.lmode !== mode;
      $('labStart').hidden = running;
      $('labPause').hidden = !running;
      $('labStop').hidden = !running;
      $('labHide').title = running ? '收起，任务会保留在工作台中' : '返回工作台';
      $('labHide').setAttribute('aria-label', $('labHide').title);
    }
    function progress(p) {
      const running = ['running', 'paused', 'pausing'].includes(p.status);
      const done = p.status === 'complete';
      const s = active.spec;
      const verify = p.phase === 'verify',
        stageStart = verify ? s.count : 0;
      const frac = (p.done - stageStart) / Math.max(1, p.total - stageStart);
      const progress = done ? 100 : Math.min(99.9, Math.floor(frac * 1000) / 10);
      const action = running
        ? p.phase === 'verify'
          ? '样本外复验'
          : p.phase === 'mc'
            ? '路径模拟'
            : '训练计算'
        : '';
      dialog.dataset.status = p.status;
      dialog.dataset.done = String(p.done);
      dialog.dataset.total = String(p.total);
      dialog.dataset.threads = String(p.width);
      $('labProgress').value = progress;
      $('labThreads').disabled = running && p.status !== 'paused';
      $('labCheckpoint').hidden = p.status !== 'paused';
      if (p.status === 'paused') {
        $('labCheckpoint').disabled = false;
        $('labCheckpoint').textContent = '保存进度';
      }
      $('labPause').disabled = p.status === 'pausing';
      $('labPause').textContent = p.status === 'paused' ? '继续' : p.status === 'pausing' ? '暂停中' : '暂停';
      const delta = stageStart;
      $('labStatus').textContent = done
        ? completedText(p, s)
        : `${p.status === 'running' ? action : labels[p.status]} · ${num(p.done - delta)} / ${num(p.total - delta)}  ${progress}%`;
      $('labTiming').textContent =
        `${p.width} 线程 · ${duration(p.elapsed)}` +
        (p.status === 'running' ? (p.done ? ' · 约剩 ' + duration(p.eta) : ' · 正在准备') : '');
      const bg = $('labBackground');
      bg.hidden = dialog.open;
      bg.textContent =
        modeText[mode] +
        ' · ' +
        (p.status === 'running' ? action : labels[p.status]) +
        ' ' +
        progress +
        '%　' +
        (running ? '查看进度' : '查看结果') +
        ' ›';
      if (running) {
        const msg = $('lrLive');
        if (msg) {
          const valid =
            active.spec.mode === 'walk'
              ? p.out.folds.filter((f) => f.seen === active.spec.space.count).length
              : p.out.eligible?.[active.spec.metric];
          const amount = !active.spec.mc
            ? active.spec.mode === 'walk'
              ? `已训练 ${num(valid)} 轮`
              : `符合条件 ${num(valid)} 组`
            : `生成 ${num(p.done)} 条`;
          msg.innerHTML = `<b>${h(action)}</b><span>${amount}</span><span>${num(p.speed)} 次/秒</span>${active.spec.mc ? '' : '<span>' + num(p.out.hits || 0) + ' 次指标复用</span>'}`;
        }
        return;
      }
      lock(false);
      const rec = active;
      active = null;
      if (done) {
        rec.out = p.out;
        rec.progress = p;
        if (rec.spec.mc) rec.report = A.monteReport(rec.spec.mc, p.out.paths, p.out.fan);
        results[mode] = rec;
        $('labStart').querySelector('span').textContent = '重新运行';
        renderResult(rec);
      } else {
        const msg = p.message || '本轮已停止，部分结果不用于排名。';
        if (results[mode]) renderResult(results[mode]);
        else {
          $('labSummary').innerHTML = '';
          $('labChoice').innerHTML = '';
          $('labTools').innerHTML = toolTitle(labels[p.status]);
          panel.innerHTML = learn(labels[p.status], h(msg));
        }
        if (p.message) noteError(p.message);
      }
      contextBar();
    }
    function switchMode(next) {
      if (pool.active) return;
      clearTimeout(refreshTimer);
      mode = next;
      modeFields();
      refresh(false);
      const rec = results[mode];
      if (rec && rec.key === activeKey && spec) {
        const p = rec.progress;
        $('labProgress').value = 100;
        $('labStatus').textContent = completedText(p, rec.spec);
        $('labTiming').textContent = p.width + ' 线程 · ' + duration(p.elapsed);
        $('labStart').querySelector('span').textContent = '重新运行';
        dialog.dataset.status = 'complete';
        renderResult(rec);
      }
    }
    function refresh(fromCode = false) {
      if (pool.active) return;
      clearTimeout(refreshTimer);
      if (fromCode || lastInput) {
        rebuildInputs();
        lastInput = 0;
      }
      syncRanges();
      showReport = false;
      noteError('');
      activeKey = '';
      dialog.dataset.status = 'ready';
      $('labStart').querySelector('span').textContent = verbs[mode];
      try {
        spec = specification();
        activeKey = keyOf(spec);
        preview();
      } catch (e) {
        spec = null;
        noteError(e.message);
        $('labStart').disabled = true;
        $('labStatus').textContent = '请检查设置';
        $('labTiming').textContent = '';
        $('labProgress').value = 0;
        $('labChoice').innerHTML = '';
        $('labSummary').innerHTML = '';
        $('labTools').innerHTML = toolTitle('设置待补充');
        panel.innerHTML = learn('暂时无法运行', h(e.message));
      }
      if (results[mode])
        $('labChoice').innerHTML =
          `<span class="lrMethod">上轮结果已保留，修改设置后需重新运行。</span><button id="lrPrevious" class="link">查看上轮</button>`;
    }
    function start() {
      if (pool.active) return;
      refresh(false);
      if (!spec) return;
      const name =
        mode === 'mc'
          ? mcSource().name
          : isCombo()
            ? '条件组合'
            : val('lrCode') === source().code
              ? source().name
              : '自定义研究';
      active = {
        name,
        spec,
        key: activeKey,
        code: mode === 'mc' ? mcSource().out.plan?.code || '长期持有' : isCombo() ? '' : val('lrCode'),
      };
      lock(true);
      $('lrLoadPoint')?.setAttribute('disabled', '');
      $('lrSync')?.setAttribute('disabled', '');
      $('labChoice').innerHTML = '<div class="lrRuntime" id="lrLive"></div>';
      try {
        pool.run(spec, market(), width(), progress);
      } catch (e) {
        lock(false);
        active = null;
        noteError(e.message);
      }
    }

    function download(rec) {
      const s = rec.spec,
        c = s.cfg,
        o = rec.out,
        w = baseWindow;
      const lines = [];
      const add = (...r) => lines.push(r.map(csvCell).join(','));
      add('Fathom 1.4', modeText[s.mode], rec.name, c.symbol, c.frequency, w.dates[0], w.dates.at(-1));
      add(
        '初始资金 USD',
        c.capital,
        '手续费 %',
        c.fee,
        '滑点 %',
        c.slip,
        '分红再投',
        c.dividends ? '是' : '否',
        '缺口',
        w.gaps.length,
      );
      add(
        '实际工作线程',
        rec.progress.width,
        '用时 ms',
        Math.round(rec.progress.elapsed),
        '收益与回撤单位',
        '小数',
      );
      if (s.mc) {
        const a = s.mc;
        add('规则', rec.code);
        add(
          '循环区块抽样',
          '种子',
          a.seed,
          '路径数',
          a.count,
          '长度',
          a.horizon,
          '区块',
          a.block,
          '回撤警戒线',
          a.limit,
        );
        add('亏损占比', rec.report.loss, '触及回撤线占比', rec.report.hit);
        add('分位', 'P5', 'P25', 'P50', 'P75', 'P95');
        add('净收益', ...rec.report.totals);
        add('最大回撤', ...rec.report.draws);
        add('路径号', '期末收益', '期末资金 USD', '最大回撤');
        for (let i = 0; i < a.count; i++) {
          const x = o.paths[i * 2];
          add(i + 1, x, (1 + x) * c.capital, o.paths[i * 2 + 1]);
        }
      } else {
        const k = s.mode === 'walk' ? s.metric : ranking;
        add(
          '训练依据',
          metricText[k],
          '组合数',
          s.space.count,
          '最少成交笔数',
          s.minFills,
          '未达门槛',
          o.rejected,
          '无效',
          o.invalid,
        );
        if (rec.code) add('搜索规则', rec.code);
        if (s.space.kind === 'grid') {
          for (const axis of s.space.axes) add('参数', axis.name, '取值', axis.values.join(', '));
        }
        const keys = ['total', 'maxDD', 'sharpe', 'fills', 'exposure', 'winRate', 'cagr'];
        const names = ['收益', '最大回撤', '夏普', '成交笔数', '持仓占比', '平仓胜率', '年化'];
        const stats = (r) => keys.map((key) => r?.[key]);
        const formula = (id) => A.formula(s.space, id);
        if (s.mode === 'walk') {
          add(
            '轮次',
            '训练开始',
            '训练结束',
            '验证开始',
            '验证结束',
            '符合条件',
            '参数',
            '公式',
            ...names.map((x) => '训练' + x),
            ...names.map((x) => '样本外' + x),
            '同期持有收益',
            '超额收益',
          );
          for (const r of walkRows(rec)) {
            add(
              r.fold + 1,
              ...[...r.w.train, ...r.w.test].map((i) => market().dates[i]),
              r.count,
              r.best ? A.label(s.space, r.best.id) : null,
              r.best ? formula(r.best.id) : null,
              ...stats(r.best),
              ...stats(r.test),
              r.hold.total,
              r.test ? r.test.total - r.hold.total : null,
            );
          }
        } else {
          add('训练段', dates(s.windows[0].train), '样本外', dates(s.windows[0].test), '排序', metricText[k]);
          add(
            '训练名次',
            '编号',
            '组合',
            '公式',
            ...names.map((x) => '训练' + x),
            ...names.map((x) => '样本外' + x),
          );
          o.ranks[k].forEach((r, i) =>
            add(
              i + 1,
              r.id + 1,
              A.label(s.space, r.id),
              formula(r.id),
              ...stats(r),
              ...stats(valid(rec, r.id)),
            ),
          );
          if (o.heat) {
            const { x, y, cols, rows, bins } = o.heat;
            add('热图', x.name, y?.name, '合格数量', '指标均值', '格内优选编号', '优选公式');
            bins.forEach((b, i) => {
              const { n, sum, best } = b[k];
              add(
                i + 1,
                A.heatLabel(x, i % cols, cols),
                A.heatLabel(y, Math.floor(i / cols), rows),
                n,
                n ? sum / n : null,
                best ? best.id + 1 : null,
                best ? formula(best.id) : null,
              );
            });
          }
          if (o.all) {
            const extra = [];
            let size = 0;
            for (let i = 0; i < s.space.count; i++) {
              const r = A.readStats(o.all, i * A.COLS, i),
                ok = Number.isFinite(r.total);
              const line = [
                i + 1,
                A.label(s.space, i),
                ok ? (r.fills >= s.minFills ? '已计算' : '低于门槛') : '无效',
                ...(ok ? stats(r) : []),
              ]
                .map(csvCell)
                .join(',');
              size += line.length;
              if (size > 16000000) break;
              extra.push(line);
            }
            if (extra.length === s.space.count) {
              add('全部编号', '组合', '状态', ...names);
              lines.push(...extra);
            } else add('参数文本过长，仅导出榜单与热图');
          } else add('超过 20,000 组，仅保留训练榜单与热图');
        }
      }
      const body = '\uFEFF' + lines.join('\r\n') + '\r\n';
      if (body.length > 31000000) return noteError('导出数据超过桌面上限，请缩短区间后再试。');
      saveBlob(
        body,
        `Fathom_${document.body.dataset.demo ? '模拟_' : ''}${c.symbol}_${c.frequency === 'hour' ? '1h' : '日线'}_${c.start}_${c.end}_${modeText[s.mode]}.csv`,
        'text/csv;charset=utf-8',
      );
      $('lrPrefNote').textContent = '已请求导出本次研究结果。';
    }
    function readPrefs() {
      const prefs = {
        mode,
        threads: val('labThreads'),
        source: val('lrSource'),
        fields: {},
        params: readInputs(),
        signature: ctx.all.map((r) => r.name),
      };
      for (const c of form.querySelectorAll('input,textarea,select')) {
        if (!c.id || c.closest('#lrRanges')) continue;
        prefs.fields[c.id] = c.type === 'checkbox' ? c.checked : c.value;
      }
      const trial = ctx.all.find((x) => x.id === 'research:trial');
      if (trial) prefs.trial = { name: trial.name, code: trial.out.plan.code };
      return prefs;
    }
    function remember() {
      try {
        if (lastInput) refresh(true);
        localStorage.setItem(queueKey, JSON.stringify(readPrefs()));
        $('lrPrefNote').textContent = '已记住一套研究设置，可在此设备载入。';
      } catch {
        $('lrPrefNote').textContent = '无法保存，请检查本机存储空间。';
      }
    }
    function recall() {
      try {
        restorePrefs(JSON.parse(localStorage.getItem(queueKey)));
      } catch (e) {
        $('lrPrefNote').textContent = e.message || '无法读取设置。';
      }
    }
    function restorePrefs(data) {
      if (!data?.fields || !Object.hasOwn(modeText, data.mode)) throw new Error('没有已保存的设置。');
      const applyValue = (el, v) => {
        if (el.type === 'checkbox') el.checked = v === true;
        else if (
          typeof v === 'string' &&
          v.length <= 4800 &&
          (el.tagName !== 'SELECT' || [...el.options].some((o) => o.value === v))
        )
          el.value = v;
      };
      if (data.trial && typeof data.trial.code === 'string' && typeof data.trial.name === 'string') {
        addTrial(data.trial.name, data.trial.code);
      }
      const sameList = JSON.stringify(data.signature) === JSON.stringify(ctx.all.map((r) => r.name));
      for (const el of form.querySelectorAll('input,textarea,select')) {
        if (!el.id || el.closest('#lrRanges') || !Object.hasOwn(data.fields, el.id)) continue;
        if (!sameList && (el.dataset.side || el.id === 'lrReturnSource')) continue;
        applyValue(el, data.fields[el.id]);
      }
      applyValue($('labThreads'), data.threads);
      threads = val('labThreads');
      rebuildInputs(false, data.params || {});
      for (const id of ['lrX', 'lrY']) if ($(id)) applyValue($(id), data.fields[id]);
      switchMode(data.mode);
      $('lrPrefNote').textContent = sameList
        ? '已载入设置。仍使用当前标的、区间和成本。'
        : '工作台策略已变化，请重新核对勾选条件和模拟来源。';
    }
    function instructions() {
      modal(
        '寻优与仿真 · 方法说明',
        `
      <p>先在工作台选标的、频率、区间、成本和本金。研究只读已收盘 K 线。计算期间使用启动时的行情快照。</p>
      <details open><summary>范围、步长与组合</summary>
      <p>可在编辑器中点「参数寻优」，也可直接编辑左侧规则副本。把数值命名后，选择等距范围或指定值。比如 N = 200 用 20 到 300、步长 10。止损例子为 1% 到 10%，步长 1%。未被步长整除的终点不会额外插入。</p>
      <p>每个轴最多 10,000 个取值，每次最多 1,000 万组。组合搜索分别挑选买卖条件的非空子集，等价的单条条件会合并。参数或组合无法编译时，系统记录原因并跳过。</p></details>
      <details><summary>排名、热力图与样本外</summary><p>收盘给出信号，下一根开盘成交。默认至少有一笔成交才入榜。按训练收益最高、最大回撤最接近零或夏普最高排序，数值相同时依次比较训练收益和原始顺序。夏普至少需 30 根有波动的收益序列。</p>
      <p>先固定三个榜单，各取前 100 组，再在留出的末段验证。反复根据验证结果修改规则会削弱独立性。热图颜色表示当前指标的相对高低，格子过多时分箱取均值，其他轴同时平均。点击格子选出其中训练表现最高的一组。</p></details>
      <details><summary>滚动验证</summary><p>按 K 线根数切分，以尾部为准对齐完整窗口。每次向前移动一个验证长度。仅用本轮训练排名第一的参数测试下一段。固定长度或固定起点两种训练方式可选。每段都从空仓和初始资金开始，允许用段前数据预热指标和计算首根开盘信号。结束按收盘计价，结果不拼成连续实盘收益。</p></details>
      <details><summary>蒙特卡洛模拟</summary><p>按均匀随机起点，从所选策略扣除交易成本后的历史收益序列中有放回地抽取定长连续片段，到末尾时回绕。将净收益逐根复利，跟踪相对历史峰值的最大回撤。每条路径从本金开始，不重新生成价格和成交。结果只能反映给定历史与抽样假设。</p><p>模拟范围 100 至 200,000 条，每条最多 50,000 根，总计最多 40 亿个模拟点。区间图最多用前 10,000 条。P5 代表第 5 百分位数。</p></details>
      <details><summary>CPU、暂停与导出</summary><p>自动并发最多 8 线程，可手动选至系统报告的上限，最多 32。小任务会减少工作线程。暂停会等待已发出的批次完成。暂停后可改线程数，再点继续。收起窗口可继续研究。停止时放弃本轮计算。退出应用后任务结束。</p>
      <p>需要跨重启继续时，先暂停，等已分配的批次完成再点「保存进度」。本机保留一份存档，包含已完成的统计和行情快照。重开面板后点击「恢复进度」，载入后按「继续」。存档将保留至手动删除或替换。</p>
      <p>「记住设置」在本机保留一套配置。研究结果仅保留在本次会话。CSV 包含当前榜单、热图和复验值，20,000 组以内还会附上训练汇总。滚动验证与蒙特卡洛可导出逐轮或逐路径数据。</p></details>`,
      );
    }

    function initialize(draft = null, target = mode) {
      ctx = context();
      sourceDraft = draft;
      restored = false;
      results = {};
      record = null;
      active = null;
      choice = null;
      clearTimeout(refreshTimer);
      lastInput = 0;
      buildForm();
      contextBar();
      switchMode(target);
    }
    function open(draft = null) {
      if (!ctx) initialize(draft, draft ? 'grid' : mode);
      else if (!pool.active) {
        if (
          draft ||
          sourceDraft ||
          (!sameForm(ctx, context()) && !results[mode]) ||
          (!same(ctx, context()) && $('labBackground').hidden)
        )
          initialize(draft, draft ? 'grid' : mode);
        else if (same(ctx, context()) && !sameForm(ctx, context())) {
          // Keep the report when returning from "add to comparison", while
          // refreshing the catalog of available strategies.
          const old = results,
            prev = readPrefs(),
            visible = showReport;
          ctx = context();
          buildForm();
          restorePrefs(prev);
          results = old;
          if (visible && results[mode]) renderResult(results[mode]);
        }
      }
      contextBar();
      readMeta();
      $('labBackground').hidden = true;
      if (!dialog.open) dialog.showModal();
      dialog.querySelector('[data-lmode][aria-pressed="true"]')?.focus({ preventScroll: true });
    }
    function choose() {
      if (!record || !choice) return;
      const s = record.spec;
      const code = A.formula(s.space, choice.id);
      const label = A.label(s.space, choice.id);
      const name = s.space.kind === 'combo' ? '组合 · ' + label : record.name + ' · ' + label;
      try {
        if (!same(ctx, context()) && (!sourceDraft || restored)) {
          modal(
            '加入当前工作台？',
            `<p>这组参数来自 ${h(cfg().symbol)} 的研究快照。工作台已更新，将按当前 ${h(context().cfg.symbol)} 的行情和区间重新回测。</p><pre class="formula">${h(code)}</pre>`,
            '<button class="btn" data-do="closeModal">取消</button><button class="btn primary" id="lrConfirmAdd">加入并回测</button>',
          );
          $('lrConfirmAdd').onclick = () => {
            $('modal').close();
            add(name, code);
          };
          return;
        }
        add(name, code);
      } catch (e) {
        noteError(e.message);
      }
    }
    function add(name, code) {
      try {
        const message = apply(name, code, !!sourceDraft && !restored);
        dialog.close();
        toast(message);
      } catch (e) {
        modal('暂时无法加入', `<p>${h(e.message)}</p><pre class="formula">${h(code)}</pre>`);
      }
    }
    function edited(e) {
      if (pool.active) return;
      const el = e.target;
      if (!form.contains(el)) return;
      if (el.id === 'lrCode') lastInput = 1;
      if (el.id === 'lrSource') {
        fromSource();
        lastInput = 0;
      }
      if (el.id === 'lrSearch') modeFields();
      if (el.id === 'lrX' && $('lrX').value === $('lrY').value) {
        $('lrY').value = paramFields.find((d) => d.id !== el.value).id;
      }
      if (el.id === 'lrY' && $('lrX').value === $('lrY').value) {
        $('lrX').value = paramFields.find((d) => d.id !== el.value).id;
      }
      $('lrPrefNote').textContent = '';
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => refresh(), el.tagName === 'TEXTAREA' ? 240 : 80);
    }
    form.addEventListener('input', edited);
    $('labThreads').onchange = () => {
      threads = val('labThreads');
      if (pool.status === 'paused') {
        pool.resize(width());
        return;
      }
      if (!showReport) refresh();
    };
    $('labStart').onclick = start;
    $('labCheckpoint').onclick = mark;
    $('labStop').onclick = () => pool.stop();
    $('labPause').onclick = () => (pool.status === 'paused' ? pool.resume() : pool.pause());
    $('labHide').onclick = () => dialog.close();
    $('labHelp').onclick = instructions;
    dialog.addEventListener('close', () => {
      if (pool.active) $('labBackground').hidden = false;
      if (!pool.active && sourceDraft && !restored) ctx = null;
    });
    dialog.addEventListener('change', (e) => {
      if (e.target.id === 'lrRank') {
        ranking = e.target.value;
        renderResult(record, false);
      }
    });
    dialog.addEventListener('click', (e) => {
      const b = e.target.closest('button,tr[data-result],tr[data-fold]');
      if (!b || b.disabled) return;
      const d = b.dataset;
      const row = b.closest('[data-result],[data-fold]');
      if (d.lmode) {
        if (d.lmode !== mode) switchMode(d.lmode);
        return;
      }
      if (d.lview) {
        view = d.lview;
        renderResult(record, false);
        return;
      }
      if (d.rank) {
        ranking = d.rank;
        renderResult(record, false);
        return;
      }
      if (d.cell !== undefined) {
        setChoice(record.out.heat.bins[+d.cell][ranking].best);
        return;
      }
      if (row?.dataset.result !== undefined) {
        setChoice(record.out.ranks[ranking].find((r) => r.id === +row.dataset.result));
        return;
      }
      if (row?.dataset.fold !== undefined) {
        const n = +row.dataset.fold;
        setChoice(record.out.folds[n].best, n);
        return;
      }
      if (d.paths) {
        $('lrPaths').value = d.paths;
        refresh();
        return;
      }
      switch (b.id) {
        case 'lrSync':
          initialize(null, mode);
          break;
        case 'lrLoadPoint':
          restorePrompt();
          break;
        case 'lrApply':
          choose();
          break;
        case 'lrDetail':
          showDetail();
          break;
        case 'lrSimulate':
          simulateSelected();
          break;
        case 'lrCSV':
          download(record);
          break;
        case 'lrPrevious':
          if (results[mode]) {
            renderResult(results[mode]);
            $('labStatus').textContent = '上轮结果 · 当前设置尚未运行';
            $('labTiming').textContent = duration(record.progress.elapsed);
          }
          break;
        case 'lrPreset':
          $('lrSource').value = 'p.0';
          fromSource();
          refresh();
          break;
        case 'lrExtract':
          try {
            $('lrCode').value = A.exposeNumbers(val('lrCode'));
            refresh(true);
          } catch (e) {
            noteError(e.message);
          }
          break;
        case 'lrRemember':
          remember();
          break;
        case 'lrRecall':
          recall();
          break;
        case 'lrReset':
          buildForm();
          switchMode(mode);
          break;
      }
    });
    panel.addEventListener('pointerover', (e) => {
      const hint = e.target.closest('[data-hint]')?.dataset.hint;
      if (hint && $('lrHeatInfo')) $('lrHeatInfo').textContent = hint;
    });
    window.addEventListener('pagehide', () => pool.dispose());
    return {
      open,
      get running() {
        return pool.active || saving;
      },
    };
  },
};
