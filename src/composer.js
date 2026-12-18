(function (root) {
  'use strict';
  const V = root.QLVisualRules;
  const byId = (id) => document.getElementById(id);
  const names = {
    CLOSE: '收盘价',
    OPEN: '开盘价',
    LOW: '最低价',
    HIGH: '最高价',
    VOL: '成交量',
    VIX: 'VIX',
    RET: '涨跌幅',
    MA: 'MA 均线',
    EMA: 'EMA 均线',
    WMA: 'WMA 均线',
    PNL: '持仓收益',
    BARS: '持仓根数',
    TRAIL: '持仓回撤',
    HELD: '当前持仓',
    VIX_NEW: 'VIX 更新',
    NUM: '数值',
    PCT: '百分比',
  };
  const short = (id) => names[id] || (V.meta.get(id).field ? V.meta.get(id).title : id);
  const help = (id) =>
    V.meta.get(id)?.info || (id === 'PCT' ? '输入百分数，例如 8 表示 8%' : '输入一个固定数值');
  const quickIds = [
    'CLOSE',
    'MA',
    'EMA',
    'VIX',
    'RSI',
    'RET',
    'VOL',
    'DIF',
    'DEA',
    'BOLL_UP',
    'BOLL_LOW',
    'DD',
    'PNL',
    'TRAIL',
    'BARS',
  ];
  const special = [
    { id: 'NUM', category: '数值', title: '固定数值', info: '直接输入一个数，例如 VIX 高于 30。' },
    { id: 'PCT', category: '数值', title: '百分比', info: '按百分数填写，例如 -8 表示 -8%。' },
  ];
  const measureName = (id, i) => {
    if (V.argType(id, i) === 'multiple') return '标准差倍数';
    if (['DIF', 'DEA', 'HIST'].includes(id)) return ['快线', '慢线', '信号线'][i] + '周期';
    if (['NUM', 'PCT'].includes(id)) return id === 'PCT' ? '百分比' : '数值';
    return '周期';
  };
  const activeClass = (value) => (value ? ' active' : '');
  const disabled = (value) => (value ? ' disabled' : '');
  const dynamic = (row) => V.meta.get(row.left.id)?.dynamic || V.meta.get(row.right?.id)?.dynamic;
  function create(ctx) {
    const { html, icon, pct, signed, fmt, money, choiceList, context } = ctx;
    const dialog = byId('composer');
    const picker = byId('operandPicker');

    let sweep = null,
      trial = 0,
      axis = null;
    const availableAxes = () => V.axes(model, synced);
    const recommendedName = () => (sweep?.extra.length && axis ? axis.field + ' 多参数' : V.nameFor(model));
    const output = () => (sweep ? V.groupCode(model, axis, sweep.extra) : V.encode(model));
    const actualAxis = () =>
      availableAxes().find(
        (a) => a.key === sweep?.key && (!sweep.signature || a.signature === sweep.signature),
      );
    function newSweep(a, extra = []) {
      sweep = a ? { key: a.key, signature: a.signature, extra } : null;
      trial = 0;
      byId('sweepEntry').value = '';
      clearSweepError();
    }
    function clearSweepError(message = '') {
      const el = byId('sweepError');
      el.hidden = !message;
      el.textContent = message;
      byId('sweepEntry').setAttribute('aria-invalid', String(!!message));
    }
    function suggestions(a) {
      const v = +a.current;
      if (!Number.isFinite(v)) return [];
      let choices;
      if (a.kind === 'window') choices = [2, 3, 5, 10];
      else if (a.kind === 'period') {
        choices = ['MA', 'WMA', 'EMA', 'VWMA', 'VMA'].includes(a.field)
          ? [10, 20, 50, 60, 100, 150, 200, 250]
          : [5, 7, 9, 12, 14, 20, 26, 30];
      } else if (a.kind === 'multiple') choices = [1, 1.5, 2, 2.5, 3];
      else if (a.field === 'BARS') choices = [5, 10, 15, 20, 30, 60];
      else if (a.field === 'VIX') choices = [12, 15, 18, 20, 25, 28, 30, 35, 40];
      else if (a.unit === '%') choices = [2, 5, 8, 10, 12, 15, 20, 25].map((n) => (v < 0 ? -n : n));
      else if (['RSI', 'K', 'D', 'J', 'MFI', 'ADX'].includes(a.field))
        choices = [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80];
      else choices = [0.5, 0.75, 0.9, 1.1, 1.25, 1.5].map((n) => +(v * n).toPrecision(5));
      const taken = [v, ...sweep.extra.map(Number)];
      return choices
        .filter((n) => {
          if (taken.includes(n)) return false;
          try {
            V.groupCode(model, a, [String(n)]);
            return true;
          } catch {
            return false;
          }
        })
        .sort((x, y) => Math.abs(x - v) - Math.abs(y - v))
        .slice(0, 5)
        .sort((x, y) => x - y);
    }
    function sweepControls() {
      const group = byId('sweepSettings');
      const btn = byId('compareParams');
      const axes = availableAxes();
      btn.hidden = !sweep && !axes.length;
      btn.setAttribute('aria-expanded', !!sweep);
      btn.classList.toggle('active', !!sweep);
      group.hidden = !sweep;
      const count = (sweep?.extra.length || 0) + 1;
      byId('composeRun').innerHTML =
        icon('play') + (id ? '保存并回测' : '加入并回测') + (count > 1 ? ' ' + count + ' 组' : '');
      axis = null;
      dialog.querySelectorAll('.vValue.compared').forEach((x) => x.classList.remove('compared'));
      if (!sweep) return;
      axis = actualAxis();
      const opts = axes.map((a) => [a.key, a.label]);
      if (!axis) opts.unshift(['', '请重新选择参数']);
      byId('sweepAxis').innerHTML = choiceList(opts, axis?.key || '');
      const unit = axis?.unit || '';
      const input = byId('sweepEntry');
      input.disabled = byId('sweepAdd').disabled = !axis || count >= QLRules.limit;
      byId('sweepChosen').innerHTML =
        (axis ? `<span title="在上方条件行中修改当前值">当前 ${html(axis.current)}${unit}</span>` : '') +
        sweep.extra
          .map(
            (val, i) =>
              `<button data-sweep-drop="${i}" aria-label="移除 ${html(val)}${unit}" title="移除此组">${html(val)}${unit}${icon('close')}</button>`,
          )
          .join('');
      byId('sweepHints').innerHTML =
        axis && count < QLRules.limit
          ? '<span>可选值</span>' +
            suggestions(axis)
              .map((n) => `<button data-sweep-add="${n}">${icon('plus')}${n}${unit}</button>`)
              .join('') +
            `<span class="sweepCount">${count} / ${QLRules.limit} 组</span>`
          : `<span>${axis ? '已达到 12 组上限' : '原条件已变化，请选一个新参数或取消对比。'}</span>`;
      for (const ref of axis?.target || []) {
        dialog.querySelector(`[data-value="${ref}"]`)?.parentElement.classList.add('compared');
      }
    }
    function addValues(value) {
      if (!axis || !sweep) return false;
      try {
        const items = String(value)
          .normalize('NFKC')
          .trim()
          .split(/[\s,、]+/)
          .filter(Boolean);
        if (!items.length) throw new Error('可以点击可选值，或填写数字后按回车');
        const inputs = items.map((v) => {
          const raw = (axis.unit === '%' ? v.replace(/%$/, '') : v).replace('−', '-');
          if (!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw))
            throw new Error('请输入数字，多个数值之间用逗号隔开');
          return raw;
        });
        const next = [...sweep.extra, ...inputs];
        V.groupCode(model, axis, next);
        remember();
        sweep.extra = next;
        trial = 0;
        byId('sweepEntry').value = '';
        clearSweepError();
        schedule();
        return true;
      } catch (e) {
        clearSweepError(e.message);
        return false;
      }
    }
    const rankingMarkup = (results) =>
      results.length < 2
        ? ''
        : `<div class="trialList" role="group" aria-label="参数对比，按上下方向键切换试算">
      <div><span>${html(axis.name)}</span><span>总收益率</span><span>最大回撤</span><span>成交</span></div>
      ${results.map((r, i) => `<button data-trial="${i}" tabindex="${i === trial ? 0 : -1}" aria-pressed="${i === trial}" title="查看资金曲线，按 ↑ ↓ 切换参数组"><b>${html(i ? sweep.extra[i - 1] : axis.current)}${axis.unit}</b>${signed(r.stats.total)}<span>${pct(r.stats.maxDD)}</span><span>${fmt(r.stats.fills, 0)}</span></button>`).join('')}</div>`;
    function appendTypedValues() {
      const raw = byId('sweepEntry').value;
      if (!sweep || !raw.trim()) return true;
      const ok = addValues(raw);
      if (!ok) byId('sweepEntry').focus();
      return ok;
    }
    byId('compareParams').addEventListener('click', () => {
      remember();
      newSweep(sweep ? null : availableAxes()[0]);
      schedule();
      if (sweep) byId('sweepSettings').scrollIntoView({ block: 'nearest' });
    });
    byId('sweepOff').addEventListener('click', () => byId('compareParams').click());
    byId('sweepAxis').addEventListener('change', (e) => {
      const a = availableAxes().find((x) => x.key === e.target.value);
      if (!a) return;
      remember();
      newSweep(a);
      schedule();
    });
    byId('sweepEntry').addEventListener('input', () => clearSweepError());
    byId('sweepEntry').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.isComposing) {
        e.preventDefault();
        addValues(e.target.value);
      }
    });
    byId('sweepAdd').addEventListener('click', () => addValues(byId('sweepEntry').value));
    byId('sweepSettings').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.sweepAdd != null) addValues(b.dataset.sweepAdd);
      if (b.dataset.sweepDrop != null) {
        remember();
        sweep.extra.splice(+b.dataset.sweepDrop, 1);
        trial = 0;
        clearSweepError();
        schedule();
      }
    });
    const getName = () => byId('composeName').value.trim() || recommendedName();
    const rowPath = (side, i) => side + '.' + i;
    const at = (path) => {
      const [s, i] = path.split('.');
      return model[s].rows[i];
    };
    let id,
      model,
      base,
      synced,
      timer,
      lastCode,
      latest,
      dirtyStart,
      expanded = new Set(),
      undo = [],
      redo = [],
      typing = '',
      which = null,
      category = '';
    const serial = () => JSON.stringify([model, byId('composeName').value, synced, sweep]);
    const changed = () =>
      dialog.open && (dirtyStart || base !== serial() || !!(sweep && byId('sweepEntry').value.trim()));
    const danger = (text, row = '') => {
      const alert = byId('composeAlert');
      alert.textContent = text;
      alert.hidden = !text;
      dialog
        .querySelectorAll('.conditionRow')
        .forEach((r) => r.classList.toggle('invalid', r.dataset.row === row));
    };
    const syncAvailable = () => {
      const a = model.buy.rows[0],
        b = model.sell.rows[0];
      return (
        a &&
        b &&
        ['left', 'right'].some(
          (k) => a[k]?.id === b[k]?.id && a[k]?.args.some((_, i) => V.argType(a[k].id, i) === 'period'),
        )
      );
    };
    function linkValues(from = 'buy') {
      if (!synced || !syncAvailable()) return;
      const first = model[from].rows[0],
        other = model[from === 'buy' ? 'sell' : 'buy'].rows[0];
      for (const k of ['left', 'right']) {
        const part = first[k];
        if (part?.id === other[k]?.id)
          part?.args.forEach((v, i) => {
            if (V.argType(part.id, i) === 'period') other[k].args[i] = v;
          });
      }
    }
    function riskKind(row) {
      if (!row || row.when !== 'now' || !row.right) return '';
      const a = row.left.id,
        b = row.right.id,
        n = +row.right.args[0];
      if (a === 'BARS' && b === 'NUM' && row.op === '>=' && Number.isInteger(n) && n > 0) return 'bars';
      if (b !== 'PCT') return '';
      if (a === 'PNL' && row.op === '>=' && n > 0) return 'profit';
      if (row.op === '<=' && n < 0) return a === 'PNL' ? 'loss' : a === 'TRAIL' ? 'trail' : '';
      return '';
    }
    function displayRisks(batch = null) {
      model.sell.rows.forEach((r, i) => {
        const risk = riskKind(r);
        // A user-defined PNL floor can include flat or negative returns.
        // Only show a take-profit shortcut when every variant is positive.
        if (risk === 'profit' && batch?.key === 'sell.' + i + '.right.0' && batch.extra.some((v) => +v <= 0))
          return;
        if (risk) r.risk = risk;
      });
    }
    const protectRow = (key) => ({ ...V.protect(key), risk: key });
    function summaryText(row) {
      const risk = riskKind(row);
      const amount = row.right?.args[0];
      if (risk === 'loss') return '持仓亏损达到 ' + Math.abs(+amount) + '%';
      if (risk === 'trail') return '持仓回撤达到 ' + Math.abs(+amount) + '%';
      if (risk === 'profit') return '持仓盈利达到 ' + amount + '%';
      if (risk === 'bars') return '已持有 ' + amount + ' 根 K 线';
      const term = (p) => {
        if (p.id === 'NUM' || p.id === 'PCT') return (p.args[0] || '…') + (p.id === 'PCT' ? '%' : '');
        const args = p.args
          .map((v, i) =>
            V.argType(p.id, i) === 'source' ? (v === V.commonSource[p.id] ? '' : short(v)) : v || '…',
          )
          .filter(Boolean);
        return short(p.id) + (args.length ? '(' + args.join(', ') + ')' : '');
      };
      const fact =
        term(row.left) +
        (row.right
          ? ' ' + V.operators.get(row.op) + ' ' + term(row.right)
          : row.op === 'yes'
            ? '为真'
            : '为假');
      return row.when === 'now'
        ? fact
        : `最近 ${row.period || '…'} 根${row.when === 'ALL' ? '均' : '至少一次'}满足「${fact}」`;
    }
    function updateName() {
      byId('composeName').placeholder = recommendedName();
      byId('composeUndo').disabled = !undo.length;
      byId('composeRedo').disabled = !redo.length;
    }
    function remember(source = '') {
      if (!source || typing !== source) {
        undo.push(serial());
        if (undo.length > 60) undo.shift();
      }
      typing = source;
      redo = [];
      updateName();
    }
    function restore(from, to) {
      if (!from.length) return;
      to.push(serial());
      [model, byId('composeName').value, synced, sweep] = JSON.parse(from.pop());
      trial = 0;
      byId('sweepEntry').value = '';
      clearSweepError();
      expanded.clear();
      redraw();
    }
    function open(group = null, draft = null, fromCopy = false, variant = 0) {
      id = group?.id || null;
      const g = draft || group;
      const batch = g?.code ? V.readGroup(g.code) : null;
      model = batch?.model || (g?.code ? V.decode(g.code) : V.preset('ma'));
      if (!model) return false;
      displayRisks(batch);
      dirtyStart = !!draft && !fromCopy;
      undo = [];
      redo = [];
      latest = null;
      lastCode = null;
      expanded.clear();
      synced =
        (!g || fromCopy) &&
        !!syncAvailable() &&
        ['left', 'right'].every((key) => {
          const a = model.buy.rows[0][key],
            b = model.sell.rows[0][key];
          return (
            !a || a.id !== b?.id || a.args.every((v, i) => V.argType(a.id, i) !== 'period' || v === b.args[i])
          );
        });
      if (batch) synced = batch.synced;
      newSweep(batch ? availableAxes().find((a) => a.key === batch.key) : null, batch?.extra || []);
      if (batch) trial = variant;
      byId('composeName').value = g?.name || '';
      base = serial();
      const { cfg, all } = context();
      const dates = all[0].out.window.dates;
      byId('composeHeading').textContent = id ? '编辑策略' : fromCopy ? '复制为新策略' : '新建策略';
      byId('composeContext').textContent =
        cfg.symbol + ' · ' + (cfg.frequency === 'hour' ? '1 小时' : '日线');
      byId('composeRange').textContent = dates[0].slice(0, 10) + ' 至 ' + dates.at(-1).slice(0, 10);
      byId('composeRemove').hidden = byId('composeCopy').hidden = !id;
      byId('composeRun').innerHTML = icon('play') + (id ? '保存并回测' : '加入并回测');
      byId('composeCodeWrap').open = false;
      byId('composeCode').textContent = '';
      byId('composeStats').innerHTML = '';
      byId('composePresets').innerHTML = V.presets
        .map(
          ([key, name]) => `<button data-example="${key}" title="载入${name}示例，可撤销">${name}</button>`,
        )
        .join('');
      byId('composeCost').textContent =
        `本金 ${money(cfg.capital, cfg.capital % 1 ? 2 : 0)} · 手续费 ${cfg.fee}% · 滑点 ${cfg.slip}%`;
      dialog.showModal();
      dialog.querySelector('.composeBody').scrollTop = 0;
      byId('composeFields').scrollTop = 0;
      byId('composePreview').scrollTop = 0;
      byId('composeName').focus({ preventScroll: true });
      redraw();
      preview();
      return true;
    }

    function numeric(path, part, i, label, value, unit = '', wide = false) {
      const ref = path + '.' + part + '.' + i;
      const [side, idx] = path.split('.');
      const title = V.sideTitle(side) + '条件 ' + (+idx + 1) + ' · ' + label;
      return `<label class="vValue${wide ? ' wideValue' : ''}" title="${html(title)}"><input value="${html(value)}" inputmode="decimal" maxlength="24" autocomplete="off" aria-label="${html(title)}" data-value="${ref}" />${unit ? `<span>${unit}</span>` : ''}</label>`;
    }
    function operand(part, path, slot) {
      const { id, args } = part;
      const literal = ['NUM', 'PCT'].includes(id);
      const [side, idx] = path.split('.');
      const title =
        V.sideTitle(side) + '条件 ' + (+idx + 1) + (slot === 'left' ? ' · 选择指标' : ' · 选择比较对象');
      let tail = '';
      args.forEach((v, i) => {
        const kind = V.argType(id, i);
        if (kind === 'source') {
          if (V.commonSource[id]) return;
          tail += `<select data-source="${path}.${slot}.${i}" aria-label="${html(title)} 数据来源">${choiceList(
            V.sourceOptions.map((x) => [x.id, short(x.id)]),
            v,
          )}</select>`;
        } else {
          const unit = literal
            ? id === 'PCT'
              ? '%'
              : ''
            : kind === 'multiple'
              ? '倍'
              : args.filter((_, j) => V.argType(id, j) !== 'source').length === 1
                ? '根'
                : '';
          tail += numeric(path, slot, i, short(id) + ' ' + measureName(id, i), v, unit, literal);
        }
      });
      return `<div class="vPart ${literal ? 'literal' : ''}"><button class="vChoose" data-pick-operand="${path}.${slot}" title="${html(help(id))}" aria-label="${html(title + '，当前为' + short(id))}" aria-haspopup="dialog"><span>${html(short(id))}${V.commonSource[id] && args[0] !== V.commonSource[id] ? ' · ' + html(short(args[0])) : ''}</span>${icon('chevron')}</button>${tail}</div>`;
    }
    function rowView(row, i, side) {
      const path = rowPath(side, i),
        isDynamic = dynamic(row);
      if (row.risk) {
        const labels = [
          ['loss', '止损 · 持仓亏损'],
          ['profit', '止盈 · 持仓盈利'],
          ['trail', '跟踪回撤 · 距持仓高点'],
          ['bars', '期限 · 持仓根数'],
        ];
        const label = labels.find((x) => x[0] === row.risk)[1];
        const amount = String(row.right.args[0]).replace(/^-/, '');
        const t = V.sideTitle(side) + '条件 ' + (i + 1);
        return `<div class="conditionRow" data-row="${path}"><div class="rowCore riskCore">
          <span class="vConnector${i ? '' : ' first'}">${i ? (model.sell.join === 'AND' ? '且' : '或') : '当'}</span>
          <div class="vPart"><select data-risk="${path}" title="${label}" aria-label="${t} 风控类型">${choiceList(labels, row.risk)}</select></div>
          <span class="vCompare riskLabel">达到</span>
          <div class="vPart riskInput">${numeric(path, 'right', 0, label, amount, row.risk === 'bars' ? '根' : '%', true)}</div>
          <div class="vRowTools"><button class="icon" data-regular="${path}" title="展开为普通比较条件" aria-label="展开为普通比较条件">${icon('sliders')}</button><button class="icon vDelete" title="移除此条件" aria-label="移除${t}" data-drop="${path}">${icon('close')}</button></div>
        </div></div>`;
      }
      const bool = V.isBoolean(row.left.id);
      const compare = bool
        ? [
            ['yes', '为真'],
            ['no', '为假'],
          ]
        : V.comparisons.filter(([op]) => !isDynamic || !op.startsWith('CROSS'));
      const fields = ['left', 'right'].filter((k) => V.commonSource[row[k]?.id]);
      const canTune = !isDynamic || fields.length;
      const tuned = row.when !== 'now' || fields.some((k) => V.commonSource[row[k].id] !== row[k].args[0]);
      const open = expanded.has(path);
      const sources = fields
        .map((k) => {
          const item = row[k];
          return `<label>${short(item.id)} 来源 <select data-source="${path}.${k}.0" aria-label="${short(item.id)} 来源">${choiceList(
            V.sourceOptions.map((x) => [x.id, short(x.id)]),
            item.args[0],
          )}</select></label>`;
        })
        .join('');
      const when = isDynamic
        ? ''
        : `<select data-when="${path}" aria-label="条件持续方式">${choiceList(
            [
              ['now', '当前满足'],
              ['ALL', '连续满足'],
              ['ANY', '至少一次满足'],
            ],
            row.when,
          )}</select>${row.when === 'now' ? '' : numeric(path, 'when', 0, '持续根数', row.period, '根')}`;
      const info = canTune
        ? `<div class="rowOptions" ${open ? '' : 'hidden'}>${when}${sources}<span>${html(help(row.left.id))}</span></div>`
        : '';
      const hints = { CROSSUP: '上根不高于，本根高于', CROSSDOWN: '上根不低于，本根低于' };
      return `<div class="conditionRow" data-row="${path}">
        <div class="rowCore">
          ${i ? `<span class="vConnector">${model[side].join === 'AND' ? '且' : '或'}</span>` : `<span class="vConnector first">当</span>`}
          ${operand(row.left, path, 'left')}
          <select data-compare="${path}" class="vCompare" aria-label="${V.sideTitle(side)}条件 ${i + 1} 比较方式" title="${hints[row.op] || '选择比较方式'}">${choiceList(compare, row.op)}</select>
          ${bool ? '' : operand(row.right, path, 'right')}
          <div class="vRowTools">${canTune ? `<button class="icon${activeClass(tuned || open)}" aria-label="持续根数与数据来源" title="持续根数与数据来源" data-tune="${path}" aria-expanded="${open}">${icon('sliders')}</button>` : ''}<button class="icon vDelete" title="移除此条件" aria-label="移除${V.sideTitle(side)}条件 ${i + 1}" data-drop="${path}">${icon('close')}</button></div>
        </div>
        ${info}${!open && row.when !== 'now' ? `<span class="vWhenNote">${row.when === 'ALL' ? '连续 ' + html(row.period) + ' 根满足' : '近 ' + html(row.period) + ' 根至少满足一次'}</span>` : ''}
      </div>`;
    }
    function block(side) {
      const buy = side === 'buy',
        name = V.sideTitle(side),
        { rows, join } = model[side];
      const joiner = `<div class="seg vJoin" aria-label="${name}条件的关系">${[
        ['AND', '全部满足'],
        ['OR', '任一满足'],
      ]
        .map(
          ([k, label]) =>
            `<button data-combine="${side}.${k}" class="${activeClass(join === k)}" aria-pressed="${join === k}">${label}</button>`,
        )
        .join('')}</div>`;
      const empty = buy ? '无条件买入，空仓时发出买入信号' : '不主动卖出，持有至区间结束';
      return `<section class="composeBlock ${side}"><div class="row blockHeading"><span class="vArrow">${icon(buy ? 'up' : 'down')}</span><h3>${name}条件</h3><span class="push"></span>${joiner}</div>
      ${rows.length ? rows.map((r, i) => rowView(r, i, side)).join('') : `<p class="vEmpty">${empty}</p>`}
      <div class="blockActions"><button class="link" data-insert="${side}"${disabled(rows.length >= V.maxRows)}>${icon('plus')}添加${name}条件</button>
      ${!buy ? `<div class="riskShortcuts">${V.protections.map(([key, label]) => `<button data-protection="${key}" title="添加${label}条件，按收盘信号判断"${disabled(rows.length >= V.maxRows)}>${icon('plus')}${label}</button>`).join('')}</div>` : ''}
      </div></section>`;
    }
    function redraw(focus = '') {
      typing = '';
      byId('composeRows').innerHTML = V.stages.map(block).join('');
      byId('composeSyncWrap').hidden = !syncAvailable();
      byId('composeSync').checked = !!synced;
      updateName();
      if (focus) {
        const el = dialog.querySelector(focus);
        if (el) {
          el.focus({ preventScroll: true });
          el.scrollIntoView({ block: 'nearest' });
        }
      }
      schedule();
    }

    const examples = new Map(V.presets.map(([key]) => [key, V.encode(V.preset(key))]));
    function allow(ok) {
      byId('composeRun').disabled = byId('composeCopy').disabled = byId('composeFormula').disabled = !ok;
    }
    function fail(e) {
      danger(e.message, e.row || '');
      byId('composeStats').innerHTML =
        `<div class="vFailure">${icon('info')}<b>等待修正条件</b><p>${html(e.message)}</p></div>`;
      byId('composeStats').removeAttribute('aria-busy');
      byId('composeCode').textContent = '';
      allow(false);
      lastCode = latest = null;
    }
    function schedule() {
      clearTimeout(timer);
      sweepControls();
      updateName();
      let code;
      try {
        code = output();
        danger('');
        allow(true);
      } catch (e) {
        fail(e);
      }
      dialog.querySelectorAll('[data-example]').forEach((b) => {
        const match = examples.get(b.dataset.example) === code;
        b.classList.toggle('active', match);
        b.setAttribute('aria-pressed', match);
      });
      if (!code) return;
      byId('composeCode').textContent = code;
      byId('composeStats').setAttribute('aria-busy', 'true');
      timer = setTimeout(preview, 105);
    }
    function selectTrial(index) {
      const list = dialog.querySelector('.trialList');
      if (!list) return;
      trial = Math.max(0, Math.min(index, list.querySelectorAll('[data-trial]').length - 1));
      preview();
      dialog.querySelector('[data-trial][aria-pressed=true]')?.focus({ preventScroll: true });
    }
    function preview() {
      clearTimeout(timer);
      if (!dialog.open) return null;
      try {
        const code = output();
        const scroll = lastCode === code ? dialog.querySelector('.trialList')?.scrollTop : 0;
        const { market, cfg, all } = context();
        if (lastCode !== code || !latest) {
          const plans = QLRules.compile(code);
          trial = Math.min(trial, plans.length - 1);
          latest = plans.map((plan, i) =>
            i === trial
              ? QLEngine.simulate(market, cfg, plan)
              : { plan, stats: QLEngine.summarize(market, cfg, plan, all[0].out.window) },
          );
          lastCode = code;
        }
        trial = Math.min(trial, latest.length - 1);
        if (!latest[trial].equity) {
          latest = latest.map((r, i) =>
            i === trial ? QLEngine.simulate(market, cfg, r.plan) : { stats: r.stats, plan: r.plan },
          );
        }
        const out = latest[trial],
          hold = all[0].out,
          stats = out.stats;
        const detailModel = trial === 0 ? model : V.fromPlan(out.plan) || model;
        const diff = (stats.total - hold.stats.total) * 100;
        const note = [];
        if (!stats.validBuy) note.push('买入条件没有有效值，请检查指标周期和行情覆盖。');
        else if (!stats.fills) note.push('区间内没有成交，试试调整阈值或放宽条件。');
        if (stats.conflicts) note.push(`出现 ${stats.conflicts} 次买卖条件同时满足，空仓不买，持仓卖出。`);
        if (out.window.gaps?.length) note.push('该区间有行情缺口，按已有 K 线试算。');
        if (model.sell.join === 'AND' && model.sell.rows.length > 1 && model.sell.rows.some(dynamic))
          note.push('卖出需全部满足。若希望止损单独生效，请选「任一满足」。');
        if (model.sell.rows.some((r) => ['PNL', 'TRAIL'].includes(r.left.id)))
          note.push('止损和止盈按收盘判断，实际成交价可能越过阈值。');
        const detail = V.stages
          .map((side) => {
            const { rows, join } = detailModel[side];
            const label = rows.length
              ? rows.map(summaryText).join(join === 'AND' ? '，且 ' : '，或 ')
              : side === 'buy'
                ? '空仓时买入'
                : '不主动卖出';
            return `<p class="vSentence"><b>${V.sideTitle(side)}</b><span>${html(label)}</span></p>`;
          })
          .join('');
        const stat = (name, value, key) =>
          `<div><small>${name}</small><strong data-metric="${key}">${value}</strong></div>`;
        byId('composeStats').innerHTML = `
          ${rankingMarkup(latest)}
          <div class="vTotal"><div><span>总收益率</span><strong data-metric="total">${signed(stats.total)}</strong></div>
          <div><span>较长期持有</span><b>${signed(diff, (diff > 0 ? '+' : '') + fmt(diff) + ' 个百分点')}</b></div></div>
          ${QLView.preview(out.equity, hold.equity, cfg.capital)}
          <div class="vKeys"><span>本策略</span><span>长期持有 ${pct(hold.stats.total)}</span></div>
          <div class="vStatsGrid">${stat('期末资金', money(stats.end), 'end')}${stat('最大回撤', signed(stats.maxDD), 'dd')}${stat('成交笔数', fmt(stats.fills, 0), 'fills')}${stat('持仓占比', pct(stats.exposure, false, 1), 'exposure')}</div>
          ${note.length ? `<div class="vCaution">${note.map((t) => `<p>${html(t)}</p>`).join('')}</div>` : ''}
          <div class="vReport">${detail}</div>`;
        byId('composeStats').removeAttribute('aria-busy');
        const highlight = byId('composeStats').querySelector('[data-trial][aria-pressed=true]');
        if (highlight) {
          const list = highlight.parentElement;
          // Keep the selected result in view, including the sticky heading.
          const top = highlight.offsetTop - list.firstElementChild.offsetHeight;
          const bottom = highlight.offsetTop + highlight.offsetHeight - list.clientHeight;
          list.scrollTop = Math.max(bottom, Math.min(scroll || 0, top));
        }
        byId('composeCode').textContent = code;
        danger('');
        allow(true);
        return { name: getName(), code, trial };
      } catch (e) {
        fail(e);
        return null;
      }
    }
    function commit(copy) {
      if (!appendTypedValues()) return;
      const result = preview();
      if (!result) return;
      try {
        ctx.commit(id, result, copy);
        dialog.close();
      } catch (e) {
        danger(e.message);
      }
    }
    function showPicker(spec) {
      const [side, i, slot] = spec.split('.');
      const path = side + '.' + i;
      const row = at(path);
      const selected = row?.[slot]?.id;
      const right = slot === 'right';
      const list = (right ? special : []).concat(
        V.options.filter((x) => !(side === 'buy' && x.dynamic) && !(right && V.isBoolean(x.id))),
      );
      which = { side, i, path, slot, selected, list };
      category = '常用';
      byId('operandHeading').textContent = V.sideTitle(side) + ' · ' + (right ? '选择比较对象' : '选择指标');
      byId('operandSearch').value = '';
      byId('operandHint').textContent = right
        ? '可以和另一个指标、数值或百分比比较。'
        : '选中指标后可继续调整比较方式和数值。';
      byId('operandTabs').innerHTML = [...new Set(['常用', '全部', ...list.map((x) => x.category)])]
        .map((k) => `<button data-kind="${k}">${k}</button>`)
        .join('');
      picker.showModal();
      filter();
      byId('operandSearch').focus();
    }
    function filter() {
      const query = byId('operandSearch').value.trim().toUpperCase();
      picker.querySelectorAll('[data-kind]').forEach((b) => {
        const active = b.dataset.kind === (query ? '全部' : category);
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', active);
      });
      let list = which.list;
      if (query) {
        list = list.filter((x) =>
          [x.id, x.title, short(x.id), x.category, x.info].join(' ').toUpperCase().includes(query),
        );
        list.sort((a, b) => Number(b.id === query) - Number(a.id === query));
      } else if (category === '常用') {
        const ids = [...new Set(['NUM', 'PCT', which.selected, ...quickIds])];
        list = ids.map((id) => list.find((x) => x.id === id)).filter(Boolean);
      } else if (category !== '全部') list = list.filter((x) => x.category === category);
      byId('operandResults').innerHTML =
        list
          .map((x) => {
            const active = which.selected === x.id;
            return `<button data-operand="${x.id}" class="operandOption${activeClass(active)}" aria-pressed="${active}"><strong>${x.id === 'NUM' ? '123' : x.id === 'PCT' ? '%' : x.id}</strong><span><b>${html(x.title)}</b><small>${html(x.info)}</small></span>${active ? icon('check') : ''}</button>`;
          })
          .join('') || '<p class="vEmpty">没有匹配的指标，试试名称或英文缩写。</p>';
      byId('operandResults').scrollTop = 0;
    }
    function choose(key) {
      const { side, i, path, slot, selected } = which;
      picker.close();
      if (selected === key) return;
      remember();
      const rows = model[side].rows;
      if (slot === 'left') {
        rows[i] = V.makeRow(key, side);
        if (+i === 0) synced = false;
      } else {
        const r = rows[i];
        const old = r[slot];
        r[slot] = V.makeOperand(key);
        if (['PCT', 'NUM'].includes(key) && ['PCT', 'NUM'].includes(old.id)) r[slot].args[0] = old.args[0];
        if (dynamic(r)) {
          if (r.op.startsWith('CROSS')) r.op = r.op === 'CROSSUP' ? '>' : '<';
          r.when = 'now';
        }
        if (+i === 0) synced = false;
      }
      redraw(`[data-pick-operand="${path}.${slot}"]`);
      if (['NUM', 'PCT'].includes(key)) dialog.querySelector(`[data-value="${path}.${slot}.0"]`)?.select();
    }

    function requestClose() {
      if (changed()) ctx.discard();
      else dialog.close();
    }
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      requestClose();
    });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      clearTimeout(timer);
      latest = null;
      lastCode = null;
      undo = [];
      redo = [];
      ctx.closed();
    });
    byId('operandSearch').addEventListener('input', filter);
    picker.addEventListener('click', (e) => {
      const target = e.target.closest('button');
      if (!target) return;
      const d = target.dataset;
      if (d.kind) {
        category = d.kind;
        byId('operandSearch').value = '';
        filter();
        byId('operandSearch').focus();
      } else if (d.operand) choose(d.operand);
      else if (target.id === 'operandClose') picker.close();
    });
    picker.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      const list = Array.from(byId('operandResults').querySelectorAll('button'));
      const i = list.indexOf(document.activeElement);
      if (e.key === 'Enter' && e.target === byId('operandSearch')) {
        e.preventDefault();
        list[0]?.click();
      } else if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        const next = e.key === 'ArrowDown' ? i + 1 : i - 1;
        if (next < 0) byId('operandSearch').focus();
        else list[Math.min(list.length - 1, next)]?.focus();
      }
    });
    byId('composeName').addEventListener('beforeinput', () => remember('name'));
    dialog.addEventListener('focusout', () => {
      typing = '';
    });
    dialog.addEventListener('input', (e) => {
      const path = e.target.dataset.value;
      if (!path) return;
      remember(path);
      const [side, i, part, j] = path.split('.');
      const row = at(path);
      const raw = e.target.value.normalize('NFKC').trim().replace('−', '-');
      if (part === 'when') row.period = raw;
      else {
        row[part].args[j] = row.risk && ['loss', 'trail'].includes(row.risk) && raw ? '-' + raw : raw;
        if (i === '0' && synced && syncAvailable() && V.argType(row[part].id, +j) === 'period') {
          linkValues(side);
          const other = side === 'buy' ? 'sell' : 'buy';
          const input = dialog.querySelector(`[data-value="${other}.0.${part}.${j}"]`);
          if (input) input.value = model[other].rows[0][part].args[j];
        }
      }
      schedule();
    });
    dialog.addEventListener('change', (e) => {
      const d = e.target.dataset,
        value = e.target.value;
      if (d.risk) {
        remember();
        model.sell.rows[+d.risk.split('.')[1]] = protectRow(value);
        redraw('[data-risk="' + d.risk + '"]');
        return;
      }
      if (!d.source && !d.compare && !d.when && e.target.id !== 'composeSync') return;
      remember();
      if (d.compare) at(d.compare).op = value;
      if (d.source) {
        const [, , part, i] = d.source.split('.');
        at(d.source)[part].args[i] = value;
      }
      if (d.when) at(d.when).when = value;
      if (e.target.id === 'composeSync') {
        synced = e.target.checked;
        linkValues();
      }
      const ref = d.source ? 'source' : d.compare ? 'compare' : d.when ? 'when' : '';
      redraw(ref ? `[data-${ref}="${d[ref]}"]` : '');
    });
    dialog.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.target.hasAttribute('data-trial') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const next = { ArrowDown: trial + 1, ArrowUp: trial - 1, Home: 0, End: Infinity }[e.key];
        if (typeof next === 'number') {
          e.preventDefault();
          selectTrial(next);
          return;
        }
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        commit(false);
      } else if (
        !['INPUT', 'TEXTAREA'].includes(e.target.tagName) &&
        ['z', 'y'].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        if (e.shiftKey || e.key.toLowerCase() === 'y') restore(redo, undo);
        else restore(undo, redo);
      }
    });
    dialog.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const d = b.dataset;
      if (d.trial != null) selectTrial(Number(d.trial));
      else if (d.pickOperand) showPicker(d.pickOperand);
      else if (d.example) {
        remember();
        newSweep(null);
        model = V.preset(d.example);
        displayRisks();
        synced = !!syncAvailable();
        expanded.clear();
        redraw();
      } else if (d.combine) {
        const [side, join] = d.combine.split('.');
        if (join === model[side].join) return;
        remember();
        model[side].join = join;
        redraw(`[data-combine="${d.combine}"]`);
      } else if (d.tune) {
        if (expanded.has(d.tune)) expanded.delete(d.tune);
        else expanded.add(d.tune);
        redraw(`[data-tune="${d.tune}"]`);
      } else if (d.regular) {
        remember();
        delete at(d.regular).risk;
        redraw('[data-compare="' + d.regular + '"]');
      } else if (d.drop) {
        const [side, i] = d.drop.split('.');
        remember();
        model[side].rows.splice(+i, 1);
        if (i === '0') synced = false;
        expanded.clear();
        redraw(`[data-insert="${side}"]`);
      } else if (d.insert) {
        const rows = model[d.insert].rows;
        showPicker(`${d.insert}.${rows.length}.left`);
      } else if (d.protection) {
        const block = model.sell,
          i = block.rows.length;
        const found = block.rows.findIndex((r) => riskKind(r) === d.protection);
        if (found >= 0) {
          const input = dialog.querySelector(`[data-value="sell.${found}.right.0"]`);
          input?.scrollIntoView({ block: 'nearest' });
          input?.select();
          return;
        }
        remember();
        if (i <= 1) block.join = 'OR';
        block.rows.push(protectRow(d.protection));
        const target = `[data-value="sell.${i}.right.0"]`;
        redraw(target);
        dialog.querySelector(target)?.select();
      } else
        switch (b.id) {
          case 'composeClose':
          case 'composeCancel':
            requestClose();
            break;
          case 'composeRun':
            commit(false);
            break;
          case 'composeCopy':
            commit(true);
            break;
          case 'composeRemove':
            ctx.remove(id);
            break;
          case 'composeUndo':
            restore(undo, redo);
            break;
          case 'composeRedo':
            restore(redo, undo);
            break;
          case 'composeFormula': {
            if (!appendTypedValues()) return;
            const result = preview();
            if (result) {
              dialog.close();
              ctx.formula(id, result);
            }
            break;
          }
        }
    });
    return {
      open,
      changed,
      summaryText,
      close: () => dialog.close(),
      get active() {
        return dialog.open;
      },
    };
  }
  root.QLComposer = { create };
})(globalThis);
