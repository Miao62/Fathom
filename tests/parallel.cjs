'use strict';
// Bounded experiment, separate from the desktop UI. Each thread simulates an entire position history.
const { Worker, isMainThread, parentPort } = require('node:worker_threads');
const { once } = require('node:events');
const { performance } = require('node:perf_hooks');
const os = require('node:os');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
if (!isMainThread) {
  const F = require('../src/feed.js'),
    I = require('../src/indicators.js'),
    E = require('../src/engine.js'),
    R = require('../src/rules.js');
  const db = require('./fixtures.cjs').market,
    feed = require('./fixtures.cjs').hours;
  const market = I.loadMarket(F.hourView(db, feed, 'BTC'), 'BTC');
  const [start, end] = F.bounds(feed, 'BTC');
  const cfg = {
    symbol: 'BTC',
    frequency: 'hour',
    start,
    end,
    capital: 10000,
    fee: 0.03,
    slip: 0.02,
    dividends: false,
  };
  function simulate(index) {
    const fast = 5 + (index % 32),
      slow = 40 + Math.floor(index / 32) * 10;
    const rule = `快线=MA(${fast})\n慢线=MA(${slow})\n买入: 快线 > 慢线 且 RSI(14) < 70\n卖出: 快线 < 慢线 或 TRAIL <= -8%`;
    const out = E.simulate(market, cfg, R.compile(rule)[0]);
    // Keep every summary and the execution sequence, avoiding per-bar messages.
    return [
      index,
      out.stats,
      createHash('sha256')
        .update(JSON.stringify(out.trades.map((x) => [x.idx, x.price, x.side])))
        .digest('hex'),
    ];
  }
  parentPort.on('message', (ids) => parentPort.postMessage(ids.map(simulate)));
  for (let j = 0; j < 10; j++) simulate(j);
  parentPort.postMessage(market.length);
} else {
  const n = Number(process.argv[2] || 512),
    width = Number(process.argv[3] || Math.min(8, os.availableParallelism()));
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 10000 ||
    !Number.isInteger(width) ||
    width < 1 ||
    width > os.availableParallelism()
  )
    throw Error('示例用法 node tests/parallel.cjs 512 8');
  const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  async function trial(count) {
    const started = performance.now();
    const pool = Array.from({ length: count }, () => new Worker(__filename));
    try {
      const sizes = await Promise.all(pool.map((w) => once(w, 'message').then((a) => a[0])));
      const warmup = performance.now() - started;
      const runs = [],
        ids = Array.from({ length: n }, (_, i) => i);
      let rows;
      for (let repetition = 0; repetition < 3; repetition++) {
        const start = performance.now();
        const batches = Array.from({ length: count }, () => []);
        ids.forEach((i) => batches[i % count].push(i));
        rows = (
          await Promise.all(
            pool.map((w, i) => {
              const result = once(w, 'message').then((a) => a[0]);
              w.postMessage(batches[i]);
              return result;
            }),
          )
        )
          .flat()
          .sort((a, b) => a[0] - b[0]);
        assert.equal(rows.length, n);
        runs.push(+(performance.now() - start).toFixed(1));
      }
      const digest = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
      const summary = {
        workers: count,
        jobs: n,
        bars: sizes[0],
        startupAndWarmupMs: +warmup.toFixed(1),
        elapsedMs: runs,
        medianMs: median(runs),
        digest,
      };
      console.log(JSON.stringify(summary));
      return summary;
    } finally {
      await Promise.all(pool.map((w) => w.terminate()));
    }
  }
  (async () => {
    const single = await trial(1),
      multi = await trial(width);
    assert.equal(single.digest, multi.digest);
    console.log(
      '相同策略和成交校验通过，中位耗时加速比 ' + (single.medianMs / multi.medianMs).toFixed(2) + 'x',
    );
  })().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
