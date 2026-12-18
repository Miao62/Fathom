(function () {
  'use strict';
  const A = globalThis.QLResearch;
  const maximum = Math.max(1, Math.min(32, Number(navigator.hardwareConcurrency) || 4));
  function createPool() {
    let blobURL = null,
      slots = [],
      seq = 0,
      job = null,
      idleTimer = 0;
    const time = () => performance.now();
    function allocate() {
      // Use the same inline modules as the normal simulation. User expressions
      // travel only as structured data, never as part of the worker source.
      if (!blobURL) {
        const sources = ['catalog', 'rules', 'indicators', 'engine', 'research', 'worker'].map(
          (id) => document.getElementById('src-' + id).textContent,
        );
        blobURL = URL.createObjectURL(new Blob([sources.join('\n;\n')], { type: 'text/javascript' }));
      }
      const w = new Worker(blobURL, { name: 'Fathom · 计算 ' + (slots.length + 1) });
      const slot = { w, market: null, ready: false, task: null };
      w.onmessage = ({ data }) => {
        if (!job || data.runId !== job.id || !slots.includes(slot)) return;
        try {
          if (data.op === 'error') throw new Error(data.message);
          if (data.op === 'ready') {
            slot.ready = true;
            pump();
          } else if (data.op === 'batch') {
            const task = slot.task;
            if (!task || data.result.from !== task.from || data.result.size !== task.size)
              throw new Error('批次校验失败');
            A.merge(job.spec, job.out, data.result, task.verify);
            const elapsed = Math.max(1, time() - slot.start);
            const target = job.spec.mc ? 4096 : 256;
            slot.chunk = Math.max(1, Math.min(target, task.size * 6, Math.floor((task.size * 80) / elapsed)));
            job.completed += task.size;
            job.busy--;
            slot.task = null;
            pump();
          }
        } catch (e) {
          fail(e);
        }
      };
      w.onerror = (e) => {
        if (slots.includes(slot)) fail(new Error(e.message || '没有启动工作线程。请减少线程数后重试。'));
      };
      w.onmessageerror = () => {
        if (slots.includes(slot)) fail(new Error('无法读取线程返回的数据'));
      };
      slots.push(slot);
    }
    function dispose() {
      clearTimeout(idleTimer);
      for (const s of slots) s.w.terminate();
      slots = [];
      if (blobURL) URL.revokeObjectURL(blobURL);
      blobURL = null;
    }
    function release() {
      for (const s of slots) s.w.postMessage({ op: 'release' });
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (!job) dispose();
      }, 90000);
    }
    function snapshot(j) {
      const now = time();
      const elapsed = (j.pausedAt || j.endedAt || now) - j.started - j.sleep + j.prior;
      const remaining = Math.max(0, j.total - j.completed);
      return {
        phase: j.phase,
        status: j.status,
        done: j.completed,
        total: j.total,
        width: j.width,
        elapsed,
        busy: j.busy,
        speed: elapsed > 0 ? (1000 * j.completed) / elapsed : 0,
        eta: j.completed > 0 ? (elapsed * remaining) / j.completed : null,
        message: j.message || '',
        out: j.out,
      };
    }
    function notify(j, force = false) {
      if (!force && time() - j.last < 115) return;
      j.last = time();
      j.update(snapshot(j));
    }
    function finish(status, message = '') {
      const j = job;
      if (!j) return;
      job = null;
      clearInterval(j.ticker);
      j.status = status;
      j.message = message;
      j.endedAt = time();
      if (status === 'complete') release();
      else dispose();
      notify(j, true);
    }
    function fail(e) {
      if (job) finish('failed', e.message || String(e));
      else dispose();
    }
    function pump() {
      const j = job;
      if (!j) return;
      if (j.cursor === j.length && !j.busy) {
        if (j.phase === 'train') {
          j.verify = A.validationQueue(j.spec, j.out);
          if (j.verify.length) {
            j.phase = 'verify';
            j.cursor = 0;
            j.length = j.verify.length;
            j.total += j.length;
            for (const s of slots) s.chunk = 1;
          } else return finish('complete');
        } else return finish('complete');
      }
      if (j.status !== 'running') {
        if (!j.busy && j.status === 'pausing') {
          j.pausedAt = time();
          j.status = 'paused';
          notify(j, true);
        }
        return;
      }
      for (const s of slots) {
        if (s.task || !s.ready || j.cursor >= j.length) continue;
        const from = j.cursor;
        const size = Math.min(
          j.length - from,
          s.chunk,
          Math.ceil((j.length - from) / Math.max(1, j.width * 2)),
        );
        j.cursor += size;
        const task = { from, size, verify: j.verify?.slice(from, from + size) };
        s.start = time();
        s.task = task;
        j.busy++;
        s.w.postMessage({ op: 'batch', runId: j.id, task });
      }
      notify(j);
    }
    // A pause only becomes durable once every assigned chunk has reported back.
    // Consequently [0,cursor) is complete; resuming cannot double-count a batch.
    function checkpoint() {
      const j = job;
      if (j?.status !== 'paused' || j.busy) throw new Error('请等待当前批次完成后保存');
      return {
        out: j.out,
        phase: j.phase,
        cursor: j.cursor,
        completed: j.completed,
        total: j.total,
        elapsed: snapshot(j).elapsed,
      };
    }
    function run(spec, market, threads, update, saved = null) {
      if (job) throw new Error('已有任务进行中');
      if (typeof Worker === 'undefined') throw new Error('当前环境不支持本机计算线程，请打开 Windows 桌面版');
      const width = Math.min(A.integer(threads, 1, maximum, '线程数'), spec.count);
      clearTimeout(idleTimer);
      const j = (job = {
        id: ++seq,
        spec,
        market,
        width,
        update,
        started: time(),
        last: -Infinity,
        status: 'running',
        total: spec.count,
        completed: 0,
        length: spec.count,
        phase: spec.mc ? 'mc' : 'train',
        cursor: 0,
        out: saved?.out || A.collect(spec),
        busy: 0,
        sleep: 0,
        prior: 0,
      });
      try {
        if (saved) {
          const verify = saved.phase === 'verify' ? A.validationQueue(spec, j.out) : null;
          const completed = verify ? spec.count + saved.cursor : saved.cursor;
          if (
            !Number.isSafeInteger(saved.cursor) ||
            saved.cursor < 0 ||
            saved.cursor >= (verify ? verify.length : spec.count) ||
            completed !== saved.completed ||
            saved.out.count !== spec.count ||
            saved.out.done !== (verify ? spec.count : saved.cursor) ||
            saved.total !== spec.count + (verify?.length || 0) ||
            !Number.isFinite(saved.elapsed) ||
            saved.elapsed < 0 ||
            (!verify && saved.phase !== j.phase)
          )
            throw new Error('进度与当前版本不兼容');
          Object.assign(j, {
            cursor: saved.cursor,
            total: saved.total,
            completed,
            phase: saved.phase,
            verify,
            length: verify ? verify.length : spec.count,
            prior: saved.elapsed,
            status: 'paused',
            pausedAt: time(),
          });
        }
        while (slots.length > width) slots.pop().w.terminate();
        while (slots.length < width) allocate();
        const snapshotMarket = spec.mc ? null : A.compactMarket(market);
        const cacheBytes = Math.min(16 * 1024 * 1024, Math.floor((160 * 1024 * 1024) / width));
        for (const s of slots) {
          s.ready = false;
          s.task = null;
          s.chunk = spec.mc ? Math.min(512, Math.max(8, Math.floor(150000 / spec.mc.horizon))) : 4;
          const refresh = !spec.mc && (s.market !== market.fields || s.bytes !== cacheBytes);
          s.w.postMessage({
            op: 'init',
            runId: j.id,
            spec,
            market: refresh ? snapshotMarket : null,
            cacheBytes,
          });
          if (refresh) {
            s.market = market.fields;
            s.bytes = cacheBytes;
          }
        }
        j.ticker = setInterval(() => {
          if (job !== j || j.status === 'paused') return;
          if (slots.some((s) => !s.ready) && time() - j.started - j.sleep > 45000)
            fail(new Error('工作线程启动超时，请减少线程数并重试'));
          else notify(j);
        }, 470);
        notify(j, true);
      } catch (e) {
        fail(e);
      }
    }
    function pause() {
      if (job?.status !== 'running') return;
      job.status = 'pausing';
      notify(job, true);
      pump();
    }
    function resume() {
      if (job?.status !== 'paused') return;
      job.sleep += time() - job.pausedAt;
      job.pausedAt = 0;
      job.status = 'running';
      notify(job, true);
      pump();
    }
    function resize(threads) {
      if (job?.status !== 'paused' || job.width === Math.min(threads, job.spec.count)) return;
      const saved = checkpoint(),
        prev = job;
      clearInterval(prev.ticker);
      job = null;
      run(prev.spec, prev.market, threads, prev.update, saved);
    }
    return {
      run,
      pause,
      resume,
      resize,
      checkpoint,
      stop: () => finish('stopped'),
      dispose: () => {
        finish('stopped');
        dispose();
      },
      get active() {
        return !!job;
      },
      get status() {
        return job?.status;
      },
    };
  }
  // Store one user-requested resume point, independent of quote and rule storage.
  async function stash(action, value = null) {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('hengce.research.1', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('checkpoints');
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('请关闭其他 Fathom 窗口后重试'));
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction(
            'checkpoints',
            action === 'write' || action === 'forget' ? 'readwrite' : 'readonly',
          );
          const store = tx.objectStore('checkpoints');
          let result;
          if (action === 'write') {
            store.put(value, 'saved');
            store.put(value.meta, 'meta');
          } else if (action === 'forget') {
            store.delete('saved');
            store.delete('meta');
          } else result = store.get(action);
          tx.oncomplete = () => {
            db.close();
            resolve(result?.result);
          };
          tx.onabort = () => {
            db.close();
            reject(tx.error || new Error('本机存储空间不足'));
          };
        } catch (e) {
          db.close();
          reject(e);
        }
      };
    });
  }
  globalThis.QLPool = { maximum, createPool, stash };
})();
