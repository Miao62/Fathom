'use strict';
// This file runs exclusively in the local, dedicated calculation worker.
let cache = null,
  context = null,
  market = null;
self.onmessage = ({ data }) => {
  const { op, runId } = data;
  try {
    if (op === 'init') {
      if (data.market) {
        market = data.market;
        cache = QLIndicators.seriesCache(market, data.cacheBytes);
      }
      context = QLResearch.workerContext(data.spec, market, cache);
      self.postMessage({ op: 'ready', runId });
    } else if (op === 'batch') {
      const result = QLResearch.compute(context, data.task);
      const transfers = result.paths ? [result.paths.buffer, result.fan.buffer] : [result.rows.buffer];
      self.postMessage({ op: 'batch', runId, result }, transfers);
    } else if (op === 'release') {
      context = null;
    }
  } catch (e) {
    self.postMessage({ op: 'error', runId, message: e.message || String(e) });
  }
};
