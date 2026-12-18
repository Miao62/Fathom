"""用另一套逐日算法核对 JS 回测结果。仅需 Python 3.10+ 及 Node.js 18+。"""
import bisect
import os
import json
import math
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / ('data' if os.environ.get('FATHOM_TEST_DATA') == 'local' else 'dist/demo')
DATA = json.loads((FIXTURES / 'market.json').read_text(encoding='utf-8'))
VIX = DATA['vix']
VIX_DATES = [d for d, _ in VIX]

NODE = r"""
const fs=require('node:fs');
const E=require('./src/engine.js'), I=require('./src/indicators.js'), R=require('./src/rules.js');
const db=require('./tests/fixtures.cjs').market;
const scenarios=JSON.parse(fs.readFileSync(0,'utf8'));
const result=scenarios.map(s=>{
 const rule=s.formula?R.compile(s.formula)[0]:null;
 const x=E.simulate(I.loadMarket(db,s.asset),s,rule);
 return {curve:[...x.equity], trades:x.trades.map(t=>[t.date,t.side]), dd:x.stats.maxDD};
});
process.stdout.write(JSON.stringify(result));
"""
RULES = {
    "hold": "",
    "ma": "Buy: CLOSE>MA(200)\nSell: CLOSE<MA(200)",
    "vix": "Buy: VIX>30\nSell: VIX<18",
    "both": "Buy: CLOSE>MA(50) AND VIX<25\nSell: CLOSE<MA(50) OR VIX>33"
}

def reference(case):
    rows = DATA["assets"][case["asset"]]
    start, end = case["start"], case["end"]
    fee, slip = case["fee"]/100, case["slip"]/100
    cash = case["capital"]
    shares = 0
    fills, nav = [], []
    mode = case["mode"]
    closes = [row[4] for row in rows]
    count = 50 if mode == "both" else 200
    for i, (day, price, _, _, close, _, div) in enumerate(rows):
        if day < start or day > end:
            continue
        # Directly re-read yesterday's window. No recurrence or precomputed indicator series.
        buy = mode == 'hold'
        sell = False
        if i and mode != 'hold':
            prev = rows[i-1][0]
            fear = VIX[bisect.bisect_right(VIX_DATES, prev)-1][1]
            if mode == 'vix':
                buy, sell = fear > 30, fear < 18
            elif i >= count:
                mean = math.fsum(closes[i-count:i])/count
                buy, sell = closes[i-1] > mean, closes[i-1] < mean
                if mode == 'both':
                    buy = buy and fear < 25
                    sell = sell or fear > 33
        if shares:
            dist = div if case['dividends'] else 0
            if sell:
                cash = shares*(price*(1-slip)*(1-fee)+dist)
                shares = 0
                fills.append([day, 'sell'])
            else:
                shares *= 1+dist/close
        elif buy:
            shares = (cash/(1+fee))/(price*(1+slip))
            cash = 0
            fills.append([day, 'buy'])
        nav.append(cash+close*shares)
    peak = case['capital']
    mdd = 0
    for value in nav:
        peak = max(peak, value)
        mdd = min(mdd, value/peak-1)
    return nav, fills, mdd

def main():
    runs = []
    for symbol, bars in DATA['assets'].items():
        for mode, formula in RULES.items():
            for start, end, fee, slip, div in [
                (bars[0][0], bars[-1][0], .03, .02, True),
                ('2019-06-15', '2023-08-12', 0, 0, False),
                ('2021-12-17', '2026-12-17', .03, .02, True),
                ('2020-02-01', '2020-06-30', .15, .05, True)
            ]:
                runs.append(dict(asset=symbol, mode=mode, start=start, end=end, fee=fee, slip=slip,
                                 dividends=div, capital=10000, formula=formula))
    answer = subprocess.run(['node', '-e', NODE], cwd=ROOT, input=json.dumps(runs), check=True,
                            capture_output=True, encoding='utf-8')
    results = json.loads(answer.stdout)
    if len(results) != len(runs):
        raise AssertionError("结果长度不一致")
    max_error = 0
    observations = 0
    fills = 0
    for run, actual in zip(runs, results):
        nav, trades, expected_dd = reference(run)
        if trades != actual["trades"] or len(nav) != len(actual["curve"]):
            raise AssertionError((run, "交易或净值日期不一致"))
        if abs(expected_dd-actual["dd"]) > 1e-10:
            raise AssertionError((run, "最大回撤不一致"))
        for x, y in zip(nav, actual['curve']):
            max_error = max(max_error, abs(x-y))
            if not math.isclose(x, y, rel_tol=1e-10, abs_tol=1e-7):
                raise AssertionError((run, x, y))
        observations += len(nav)
        fills += len(trades)
    print(f"PASS  {len(runs)} scenarios | {observations:,} daily values | {fills:,} fills | max abs diff USD {max_error:.10f}")

if __name__ == "__main__":
    main()
