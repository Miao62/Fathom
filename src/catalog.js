/* Public rule vocabulary. Every entry is also a self-contained example for the picker. */
(function (root) {
  'use strict';
  const catalog = [],
    fields = new Map(),
    functions = new Map(),
    aliases = new Map();
  const add = (category, id, title, code, info, names, field = false, type = 'number', dynamic = false) => {
    const item = { category, id, title, code, info, field, type, dynamic };
    catalog.push(item);
    (field ? fields : functions).set(id, item);
    for (const word of [id, ...(names ? names.split(' ') : [])]) aliases.set(word.toUpperCase(), id);
  };
  function f(category, id, title, info, names = '', type = 'number', dynamic = false) {
    add(category, id, title, id, info, names, true, type, dynamic);
  }
  f('行情', 'CLOSE', '收盘价', '拆股调整后的收盘价，单位为美元。', '收盘 收盘价 价格 现价 PRICE C');
  f('行情', 'OPEN', '开盘价', '当前 K 线的开盘价。', '开盘 开盘价 O');
  f('行情', 'HIGH', '最高价', '当前 K 线的最高价。', '最高 最高价 H');
  f('行情', 'LOW', '最低价', '当前 K 线的最低价。', '最低 最低价 L');
  f('行情', 'VOL', '成交量', 'ETF 为股数，BTC 为行情商报告的美元成交量。', '量 成交量 VOLUME V');
  f(
    '行情',
    'VIX',
    '波动率指数',
    'K 线收盘时已知的最近 VIX。日线用 Cboe 收盘值，小时模式只取已经收盘的 VIX 小时线。',
    '恐慌指数 波动率指数',
  );
  f('行情', 'VIX_NEW', 'VIX 已更新', '自上一根 K 线以来有新的已收盘 VIX 时为真。', 'VIX更新', 'boolean');
  f('行情', 'RET', '单根涨跌幅', '本根收盘价 / 上一根收盘价 − 1。写作 RET < -3%。', '涨跌幅 日收益率');
  f('行情', 'DIV', '每份分配额', 'ETF 当日每股现金分配，使用除息日。', '分红');
  f(
    '行情',
    'HOUR',
    '开盘小时',
    'K 线开盘时的小时数，0 至 23。美股按纽约时间，BTC 按 UTC。日线分别固定为 9 和 0。',
    '开盘小时 小时',
  );
  f(
    '行情',
    'MINUTE',
    '开盘分钟',
    'K 线起点的分钟数，0 至 59。比如美股 09:30 开盘的一根，HOUR 为 9，MINUTE 为 30。',
    '开盘分钟 分钟',
  );
  f('行情', 'WEEKDAY', '星期', '按 K 线日期，周一为 1，周日为 7。', '星期');
  f('行情', 'MONTH', '月份', '按 K 线日期，从 1 到 12。', '月份');
  f('行情', 'DAY', '月内日期', '按 K 线日期，从 1 到 31。', '日期号');
  const fn = (category, id, title, example, info, names = '', type = 'number') =>
    add(category, id, title, example, info, names, false, type);
  fn(
    '趋势',
    'MA',
    '简单均线',
    'MA(200)',
    '最近 N 根收盘价的算术平均。可写 MA(VIX, 20) 或 MA200。',
    'SMA 均线 移动平均',
  );
  fn(
    '趋势',
    'EMA',
    '指数均线',
    'EMA(20)',
    '以首 N 根均值为初值，权重 2/(N+1)。可指定 EMA(序列, N)。',
    '指数均线',
  );
  fn('趋势', 'WMA', '加权均线', 'WMA(20)', '线性权重，最近一根权重最大。支持 WMA(序列, N)。', '加权均线');
  fn('趋势', 'DIF', 'MACD 快慢线差', 'DIF(12, 26)', '快 EMA 减慢 EMA，亦可用 MACD(12, 26)。', 'MACD DIFF');
  fn(
    '趋势',
    'DEA',
    'MACD 信号线',
    'DEA(12, 26, 9)',
    '对 DIF 计算第 3 个参数指定周期的 EMA。',
    'SIGNAL 信号线',
  );
  fn('趋势', 'HIST', 'MACD 柱', 'HIST(12, 26, 9)', 'DIF 减 DEA，未乘 2。', 'MACDHIST MACD柱');
  fn('趋势', 'ADX', '平均趋向指数', 'ADX(14)', 'Wilder 平滑的方向运动强度，范围 0–100。');
  fn('趋势', 'PDI', '正向指标 +DI', 'PDI(14)', 'Wilder 平滑的正方向运动 / 平滑真实波幅 × 100。', 'PLUSDI');
  fn('趋势', 'MDI', '负向指标 −DI', 'MDI(14)', 'Wilder 平滑的负方向运动 / 平滑真实波幅 × 100。', 'MINUSDI');
  fn('趋势', 'BIAS', '均线偏离率', 'BIAS(20)', '收盘价 / MA(N) − 1。写作 BIAS(20) < -5%。', '乖离率');
  fn('动量', 'RSI', '相对强弱指数', 'RSI(14)', 'Wilder 平滑，范围 0–100。可指定 RSI(序列, N)。', '相对强弱');
  fn(
    '动量',
    'ROC',
    '区间涨跌幅',
    'ROC(20)',
    '收盘价 / N 根前收盘价 − 1。支持 ROC(序列, N)，可与 10% 比较。',
    '涨幅',
  );
  fn('动量', 'MOM', '价格动量', 'MOM(10)', '收盘价减去 N 根前的收盘价，单位为美元。', '动量');
  fn('动量', 'K', 'KDJ 的 K 值', 'K(9)', 'RSV 以 1/3 的权重递推，初始值 50。', 'KDJ_K');
  fn('动量', 'D', 'KDJ 的 D 值', 'D(9)', 'K 值以 1/3 的权重递推，初始值 50。', 'KDJ_D');
  fn('动量', 'J', 'KDJ 的 J 值', 'J(9)', '3 × K − 2 × D。', 'KDJ_J');
  fn('动量', 'WR', '威廉指标', 'WR(14)', 'Williams %R，最高点为 0，最低点为 −100。', 'WILLR');
  fn('动量', 'CCI', '顺势指标', 'CCI(20)', '典型价与均值的偏差除以 0.015 倍平均绝对偏差。');
  fn('波动', 'ATR', '平均真实波幅', 'ATR(14)', '真实波幅的 Wilder 平滑值，单位为美元。', '平均真实波幅');
  fn('波动', 'TR', '真实波幅', 'TR()', '高低差、最高与昨收之差绝对值、最低与昨收之差绝对值中的最大值。');
  fn(
    '波动',
    'BOLL_UP',
    '布林上轨',
    'BOLL_UP(20, 2)',
    'MA(N) 加 K 倍总体标准差。',
    'UPPER BBUP BOLL上轨 布林上轨',
  );
  fn('波动', 'BOLL_MID', '布林中轨', 'BOLL_MID(20)', '等同于 MA(N)。', 'BOLL MID 布林中轨');
  fn(
    '波动',
    'BOLL_LOW',
    '布林下轨',
    'BOLL_LOW(20, 2)',
    'MA(N) 减 K 倍总体标准差。',
    'LOWER BBLOW BOLL下轨 布林下轨',
  );
  fn('波动', 'STD', '总体标准差', 'STD(20)', 'N 根收盘价的总体标准差，可写 STD(序列, N)。');
  fn('波动', 'HV', '历史波动率', 'HV(20)', 'N 根对数收益的样本标准差年化，ETF 用 252，BTC 用 365。');
  fn(
    '波动',
    'DD',
    '距区间高点',
    'DD(252)',
    '收盘价 / 最近 N 根最高收盘价 − 1，通常为负。',
    'DRAWDOWN 价格回撤',
  );
  fn(
    '波动',
    'HHV',
    '区间最高',
    'HHV(HIGH, 20)',
    '最近 N 根的最大值，含本根。HHV(20) 默认使用 HIGH。',
    '最高值',
  );
  fn(
    '波动',
    'LLV',
    '区间最低',
    'LLV(LOW, 20)',
    '最近 N 根的最小值，含本根。LLV(20) 默认使用 LOW。',
    '最低值',
  );
  fn('量能', 'VMA', '成交量均线', 'VMA(20)', '等同于 MA(VOL, N)。', '均量');
  fn('量能', 'VRATIO', '相对成交量', 'VRATIO(20)', '本根成交量 / 含本根的 N 根平均成交量。', '量比');
  fn('量能', 'VWMA', '成交量加权均价', 'VWMA(20)', 'N 根收盘价按同期成交量加权。');
  fn('量能', 'OBV', '能量潮', 'OBV()', '上涨加量、下跌减量、平盘不变，从 0 开始。');
  fn('量能', 'MFI', '资金流量指数', 'MFI(14)', '按典型价涨跌区分正负资金流，取值 0–100。');
  fn('量能', 'CMF', '蔡金资金流量', 'CMF(20)', '按 K 线收盘位置加权的成交量之和 / 同期总成交量。');
  fn(
    '逻辑',
    'CROSSUP',
    '向上穿越',
    'CROSSUP(CLOSE, MA(200))',
    '上一根左值 ≤ 右值，本根左值 > 右值。',
    'CROSS CROSSOVER 上穿 金叉',
    'boolean',
  );
  fn(
    '逻辑',
    'CROSSDOWN',
    '向下穿越',
    'CROSSDOWN(CLOSE, MA(200))',
    '上一根左值 ≥ 右值，本根左值 < 右值。',
    'CROSSUNDER 下穿 死叉',
    'boolean',
  );
  fn('逻辑', 'REF', '引用历史值', 'REF(CLOSE, 1)', '只允许向前回看正整数根，可嵌套指标。', 'LAG 前值');
  fn(
    '逻辑',
    'ALL',
    '连续满足',
    'ALL(CLOSE > MA(20), 3)',
    '最近 N 根全部满足条件，含本根。',
    '连续 EVERY',
    'boolean',
  );
  fn(
    '逻辑',
    'ANY',
    '至少一次满足',
    'ANY(VIX > 30, 5)',
    '最近 N 根至少有一次满足条件，含本根。',
    '存在 EXIST',
    'boolean',
  );
  fn('逻辑', 'COUNT', '条件满足次数', 'COUNT(RET < 0, 5)', '最近 N 根中条件为真的根数。', '计数');
  fn('逻辑', 'SUM', '区间求和', 'SUM(VOL, 5)', '最近 N 根的数值之和。', '求和');
  fn('逻辑', 'MAX', '取较大值', 'MAX(OPEN, CLOSE)', '比较同一根上的两个数值。');
  fn('逻辑', 'MIN', '取较小值', 'MIN(OPEN, CLOSE)', '比较同一根上的两个数值。');
  fn('逻辑', 'ABS', '绝对值', 'ABS(RET)', '取数值的绝对值。', '绝对值');
  f(
    '持仓',
    'PNL',
    '持仓收益率',
    '本次持仓收盘市值 / 入场总成本 − 1。含已再投分红，不预扣卖出费用。空仓时无值。',
    '持仓收益 持仓收益率 盈亏率',
    'number',
    true,
  );
  f('持仓', 'BARS', '持仓根数', '进场当根收盘为 1，空仓为 0。', '持仓天数 持有天数 持仓周期', 'number', true);
  f(
    '持仓',
    'TRAIL',
    '持仓回撤',
    '当前持仓市值 / 入场以来最高收盘市值 − 1。峰值包含入场总成本。',
    '持仓回撤 移动回撤',
    'number',
    true,
  );
  f(
    '持仓',
    'ENTRY',
    '买入成交价',
    '本次买入成交价，含滑点，不含佣金；空仓时无值。',
    '买入价 入场价 成本价',
    'number',
    true,
  );
  f('持仓', 'HELD', '当前持仓', '持有该标的时为真。', '持仓中', 'boolean', true);
  const templates = [
    {
      name: '均线分界',
      desc: '站上均线买入，跌破卖出',
      code: 'N = 200\n买入: CLOSE > MA(N)\n卖出: CLOSE < MA(N)',
    },
    {
      name: 'VIX 逆向',
      desc: '波动率升高买入，回落卖出',
      code: '高位 = 30\n低位 = 18\n买入: VIX > 高位\n卖出: VIX < 低位',
    },
    {
      name: '均线多参数',
      desc: '一次对比 3 个周期',
      code: 'N = [100, 150, 200]\n买入: CLOSE > MA(N)\n卖出: CLOSE < MA(N)',
    },
    {
      name: 'VIX 多参数',
      desc: '两行列表交叉组合成 6 组',
      code: '入场线 = [25, 30, 35]\n离场线 = [15, 18]\n买入: VIX > 入场线\n卖出: VIX < 离场线',
    },
    {
      name: '双均线交叉',
      desc: '金叉入场，死叉离场',
      code: '快线 = EMA(20)\n慢线 = EMA(60)\n买入: 上穿(快线, 慢线)\n卖出: 下穿(快线, 慢线)',
    },
    {
      name: '趋势回调',
      desc: '长均线上方等回调，含收盘止损',
      code: '趋势 = MA(200)\n买入: CLOSE > 趋势 且 RSI(14) < 40\n卖出: RSI(14) > 65 或 CLOSE < 趋势 或 PNL <= -8%',
    },
    {
      name: '布林回归',
      desc: '跌破下轨买入，回到中轨卖出',
      code: '买入: CLOSE < BOLL_LOW(20, 2)\n卖出: CLOSE >= MA(20) 或 BARS >= 30',
    },
    {
      name: '放量突破',
      desc: '突破前高，跌破前低或跟踪止损',
      code: '上界 = REF(HHV(HIGH, 20), 1)\n下界 = REF(LLV(LOW, 10), 1)\n买入: CLOSE > 上界 且 VOL > VMA(20)\n卖出: CLOSE < 下界 或 TRAIL <= -10%',
    },
    {
      name: 'MACD 动量',
      desc: '快慢线交叉并过滤震荡',
      code: '快线 = DIF(12, 26)\n慢线 = DEA(12, 26, 9)\n买入: 上穿(快线, 慢线) 且 ADX(14) > 20\n卖出: 下穿(快线, 慢线) 或 HIST(12, 26, 9) < 0',
    },
    {
      name: '连续确认',
      desc: '连续站上或跌破 3 根再行动',
      code: '边界 = MA(100)\n买入: ALL(CLOSE > 边界, 3)\n卖出: ALL(CLOSE < 边界, 3)',
    },
    {
      name: '恐慌后反弹',
      desc: '等 VIX 回落，再判断价格趋势',
      code: '买入: ANY(VIX > 30, 10) 且 下穿(VIX, 25) 且 CLOSE > MA(20)\n卖出: VIX < 16 或 PNL >= 12% 或 BARS >= 45',
    },
    { name: '长期持有条件', desc: '始终满足买入，永不主动卖出', code: '买入: TRUE\n卖出: FALSE' },
  ];
  const api = { catalog, fields, functions, aliases, templates };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QLCatalog = api;
})(globalThis);
