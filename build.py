"""构建本地单文件回测工具。Python 3.10+，只使用标准库。"""
from __future__ import annotations
import argparse
import base64
import concurrent.futures
import csv
import datetime as dt
import hashlib
import html
import io
import json
import math
from pathlib import Path
import time
import urllib.request

HERE = Path(__file__).resolve().parent
MARKET = HERE / "data" / "market.json"
SYMBOLS = {"VOO": "VOO", "QQQ": "QQQ", "BTC": "BTC-USD"}
VIX_URL = "https://cdn-api.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv"
HISTORY = "https://query1.finance.yahoo.com/v8/finance/chart/{}?range=30y&interval=1d&events=div%2Csplits%2CcapitalGains"
BEGINS = {"VOO": "2010-09-09", "QQQ": "1999-03-10", "BTC": "2014-09-17"}
UTC = dt.timezone.utc

def read_source(key, cache=None):
    if cache:
        return (cache / ("vix.csv" if key == "VIX" else key.lower() + ".json")).read_bytes()
    url = VIX_URL if key == "VIX" else HISTORY.format(SYMBOLS[key])
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Fathom/1.6"})
            with urllib.request.urlopen(req, timeout=35) as res:
                return res.read(12_000_000)
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 + attempt)

def date_string(stamp):
    # Both morning New York ETF opens and UTC midnight BTC bars carry the correct UTC calendar date.
    return dt.datetime.fromtimestamp(stamp, UTC).date().isoformat()

def parse_asset(key, data, cutoff):
    src = json.loads(data)["chart"]["result"][0]
    meta = src["meta"]
    if meta["symbol"] != SYMBOLS[key] or meta["currency"] != "USD" or meta["dataGranularity"] != "1d":
        raise ValueError(f"{key} 标的、币种或频率不匹配")
    q = src["indicators"]["quote"][0]
    # OHLC and distributions already reflect historical split ratios, never split twice.
    events = src.get("events", {})
    payouts = {}
    for action in ("dividends", "capitalGains"):
        for record in events.get(action, {}).values():
            day = date_string(record["date"])
            amount = record["amount"]
            if not math.isfinite(amount) or amount < 0:
                raise ValueError(f"{key} {day} 分配金额无效")
            if day <= cutoff:
                payouts[day] = payouts.get(day, 0) + amount
    rows = []
    for i, stamp in enumerate(src["timestamp"]):
        day = date_string(stamp)
        if day > cutoff:
            continue
        o, h, low, c, v = [q[k][i] for k in ("open", "high", "low", "close", "volume")]
        if not all(isinstance(x, (int, float)) and math.isfinite(x) for x in (o, h, low, c, v)):
            raise ValueError(f"{key} {day} 行情有空值")
        if not (0 < low <= min(o, c) <= max(o, c) <= h and v >= 0):
            raise ValueError(f"{key} {day} OHLC 或成交量异常")
        if rows:
            gap = (dt.date.fromisoformat(day) - dt.date.fromisoformat(rows[-1][0])).days
            if gap <= 0 or gap > (1 if key == "BTC" else 7):
                raise ValueError(f"{key} {day} 日期重复、倒序或缺失过长")
        # Keep precision for early split-adjusted quotes, suppress binary floating noise.
        rows.append([day, *[round(x, 6) for x in (o, h, low, c)], int(v), round(payouts.pop(day, 0), 8)])
    if payouts or not rows or rows[0][0] != BEGINS[key]:
        raise ValueError(f"{key} 起点或分配日数据不完整，请核对来源。")
    return rows

def snapshot(raw, cutoff):
    vix = []
    for r in csv.DictReader(io.StringIO(raw["VIX"].decode("utf-8-sig"))):
        day = dt.datetime.strptime(r["DATE"], "%m/%d/%Y").date().isoformat()
        if day > cutoff:
            continue
        value = float(r["CLOSE"])
        if not math.isfinite(value) or value <= 0 or (vix and day <= vix[-1][0]):
            raise ValueError(f"VIX {day} 记录无效")
        vix.append([day, value])
    assets = {k: parse_asset(k, raw[k], cutoff) for k in SYMBOLS}
    vd = {row[0] for row in vix}
    if not vix or vix[0][0] != "1990-01-02":
        raise ValueError("VIX 序列不完整")
    for symbol in ("QQQ", "VOO"):
        missing = {r[0] for r in assets[symbol]} - vd - {"1999-12-31"}
        if missing:
            raise ValueError(f"VIX 缺少 {sorted(missing)[:5]}，请在数据同步发布后重试。")
    if assets["QQQ"][-1][0] != assets["VOO"][-1][0]:
        raise ValueError("两只 ETF 更新日期不一致，请稍后重试。")
    if {r[0] for r in assets["VOO"]} - {r[0] for r in assets["QQQ"]}:
        raise ValueError("ETF 交易日历不一致")
    if assets["BTC"][-1][0] != cutoff:
        raise ValueError(f"BTC 尚未更新到 {cutoff}，请稍后重试。")
    if (dt.date.fromisoformat(cutoff) - dt.date.fromisoformat(assets["QQQ"][-1][0])).days > 5:
        raise ValueError("ETF 数据延迟超过 5 日")
    return {"schema": 1, "cutoff": cutoff, "assets": assets, "vix": vix}

def write_atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(data, encoding="utf-8", newline="\n")
    tmp.replace(path)

# Font files ship with the project. Subsetting is an optional maintenance
# step and requires no dependencies on end users' computers.
FONT_FILES = {
    "FathomFigures.woff2": "ab746d6335ff2c009f730c4dd6fb099adcf09b8ebda04cc57c80e7a2f3da66d4",
    "FathomHan.woff2": "d6db9bdeaf235cf496a1d1600f0aa37441da8fd5f8084738ec0b43e375cb38c0",
    "IBM-Plex-Sans-OFL.txt": "37784b44044a4ffd9256702b7c0982c37e5c8887ba90c6dca0479aea93dc898d",
    "Noto-Sans-SC-OFL.txt": "1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9",
}


def pack_fonts(template):
    for filename, expected in FONT_FILES.items():
        raw = (HERE / "fonts" / filename).read_bytes()
        marker = "@@" + filename + "@@"
        if filename.endswith(".txt"):
            raw = raw.replace(b"\r\n", b"\n")
        if template.count(marker) != 1 or hashlib.sha256(raw).hexdigest() != expected:
            raise ValueError("内置字体或许可文件校验失败 " + filename)
        if filename.endswith(".woff2"):
            content = base64.b64encode(raw).decode("ascii")
        else:
            content = html.escape(raw.decode("utf-8"), quote=False)
        template = template.replace(marker, content)
    return template


def pack(data, hourly=None):
    source = HERE / "src"
    template = (source / "index.html").read_text(encoding="utf-8")
    for file in ["style.css", "lab.css", "terminal.css", "composer.css", "view.js", "visual-rules.js", "composer.js", "feed.js", "live.js", "catalog.js", "rules.js", "indicators.js", "engine.js", "candles.js", "charts.js", "research.js", "research-worker.js", "pool.js", "lab-charts.js", "lab.js", "app.js"]:
        content = (source / file).read_text(encoding="utf-8")
        marker = "@@" + file + "@@"
        if marker not in template or "</script" in content.lower():
            raise ValueError(f"打包占位符或脚本异常 {file}")
        template = template.replace(marker, content)
    template = pack_fonts(template)
    if "@@market@@" not in template:
        raise ValueError("缺少数据占位符")
    if hourly is None:
        hourly = (HERE / "data" / "intraday.json").read_text(encoding="utf-8")
    if "@@intraday@@" not in template or not all(json.loads(hourly).get(s, {}).get("bars") for s in [*SYMBOLS, "VIX"]):
        raise ValueError("小时行情或模板不完整")
    template = template.replace("@@intraday@@", hourly.replace("<", r"\u003c"))
    return template.replace("@@market@@", data.replace("<", r"\u003c"))

def main():
    ap = argparse.ArgumentParser(description="构建 Fathom 离线回测软件")
    group = ap.add_mutually_exclusive_group()
    group.add_argument("--demo", action="store_true", help="使用可复现的合成行情离线体验，不读取或覆盖本地行情")
    group.add_argument("--refresh", action="store_true", help="联网更新行情后重新打包")
    group.add_argument("--cache", type=Path, help="从已下载的 voo.json、qqq.json、btc.json 和 vix.csv 构建")
    ap.add_argument("--cutoff", help="更新时的截止日期 YYYY-MM-DD，默认 UTC 昨日")
    ap.add_argument("--output", type=Path)
    ap.add_argument("--data-only", action="store_true")
    opt = ap.parse_args()
    demo_dir = HERE / "dist" / "demo"
    if opt.demo and (opt.cutoff or opt.output):
        ap.error("--demo 固定输出至 dist/demo，不能指定 --cutoff 或 --output")
    opt.output = opt.output or (demo_dir if opt.demo else HERE / "dist") / "Fathom.html"
    if opt.output.resolve() == MARKET.resolve() or opt.output.suffix.lower() != ".html":
        raise ValueError("输出文件必须为 .html")
    if opt.demo:
        from demo import generate
        market, feed = generate()
        data = json.dumps(market, separators=(",", ":"), allow_nan=False)
        hourly = json.dumps(feed, separators=(",", ":"), allow_nan=False)
        page = pack(data, hourly) if not opt.data_only else None
        write_atomic(demo_dir / "market.json", data)
        write_atomic(demo_dir / "intraday.json", hourly)
        print("合成行情仅用于演示和测试。")
        if page:
            write_atomic(opt.output, page)
            print("已生成", opt.output)
        return
    if not (opt.refresh or opt.cache or MARKET.is_file()) or (
        not opt.data_only and not (HERE / "data" / "intraday.json").is_file()
    ):
        ap.error("缺少本地行情。离线演示用 python build.py --demo，准备本地行情用 python prepare.py --market。")
    if opt.refresh or opt.cache:
        latest = dt.datetime.now(UTC).date() - dt.timedelta(days=1)
        cutoff = min(latest, dt.date.fromisoformat(opt.cutoff)) if opt.cutoff else latest
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            keys = [*SYMBOLS, "VIX"]
            raw = dict(zip(keys, pool.map(lambda k: read_source(k, opt.cache), keys)))
        market = snapshot(raw, cutoff.isoformat())
        if MARKET.exists() and not opt.cutoff:
            previous = json.loads(MARKET.read_text(encoding="utf-8"))
            for key, bars in market["assets"].items():
                if {r[0] for r in previous["assets"][key]} - {r[0] for r in bars}:
                    raise ValueError(f"{key} 历史日线缺失，保留原数据。")
        data = json.dumps(market, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    else:
        data = MARKET.read_text(encoding="utf-8")
        market = json.loads(data)
    for key, rows in {**market["assets"], "VIX": market["vix"]}.items():
        print(key, rows[0][0], rows[-1][0], len(rows))
    if not opt.data_only:
        result = pack(data)
    if opt.refresh or opt.cache:
        write_atomic(MARKET, data)
    if not opt.data_only:
        write_atomic(opt.output, result)
        print("已生成", opt.output.resolve())

if __name__ == "__main__":
    main()
