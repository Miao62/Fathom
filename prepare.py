"""Opt-in local setup for market data and the pinned Windows SDK."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request
import zipfile

import build
from build_windows import CHECKSUMS, SDK

ROOT = Path(__file__).resolve().parent
PACKAGE = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg"
PACKAGE_SHA256 = "ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b"
DLLS = {
    "Microsoft.Web.WebView2.Core.dll": "lib/net462/",
    "Microsoft.Web.WebView2.WinForms.dll": "lib/net462/",
    "WebView2Loader.dll": "runtimes/win-x64/native/",
}
HOUR = ("https://query1.finance.yahoo.com/v8/finance/chart/{}?range=730d&interval=1h"
        "&includePrePost=false&events=div%2Csplits%2CcapitalGains")


def download(url, limit):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 Fathom/1.6"})
    with urllib.request.urlopen(req, timeout=60) as response:
        data = response.read(limit + 1)
    if not 0 < len(data) <= limit:
        raise ValueError("下载内容为空或超过大小限制")
    return data


def sdk(package):
    def verified(name, content):
        return hashlib.sha256(content).hexdigest().upper() == CHECKSUMS[name]

    if not package and all((SDK / name).is_file() and verified(name, (SDK / name).read_bytes())
                           for name in CHECKSUMS):
        print("WebView2 SDK 已就绪")
        return
    data = package.read_bytes() if package else download(PACKAGE, 20_000_000)
    if hashlib.sha256(data).hexdigest() != PACKAGE_SHA256:
        raise ValueError("WebView2 NuGet 包的 SHA-256 不匹配")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        files = {name: archive.read(DLLS.get(name, "") + name) for name in CHECKSUMS}
    for name, content in files.items():
        if not verified(name, content):
            raise ValueError("SDK 组件校验失败 " + name)
        if name not in DLLS and (SDK / name).read_bytes() != content:
            raise ValueError("请检查仓库中的组件许可文件 " + name)
    with tempfile.TemporaryDirectory(dir=SDK) as tmp:
        for name in DLLS:
            p = Path(tmp) / name
            p.write_bytes(files[name])
            p.replace(SDK / name)
    print("已核验 WebView2 SDK 1.0.4402.50 及许可文件")


def market():
    node = shutil.which("node")
    if not node or int(subprocess.check_output([node, "-p", "process.versions.node.split('.')[0]"])) < 20:
        raise ValueError("请先安装 Node.js 20 或更新版，以校验小时线")
    dest = ROOT / "data"
    dest.mkdir(exist_ok=True)
    names = ("market.json", "intraday.json")
    if any((dest / name).exists() for name in names):
        raise ValueError("data 已有行情。请保留备份后移出该目录，或在桌面版中更新行情。")
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        stage = Path(tmp)
        print("正在准备小时线与日线，仅将通过校验的两份快照写入 data。", flush=True)
        for symbol in (*build.SYMBOLS.values(), "%5EVIX"):
            (stage / (symbol + "-1h.json")).write_bytes(download(HOUR.format(symbol), 12_000_000))
        subprocess.run([node, str(ROOT / "desktop/prepare.cjs"), str(stage),
                        str(stage / names[1])], check=True)
        cutoff = (dt.datetime.now(dt.timezone.utc).date() - dt.timedelta(days=1)).isoformat()
        daily = build.snapshot({s: build.read_source(s) for s in [*build.SYMBOLS, "VIX"]}, cutoff)
        build.write_atomic(stage / names[0], json.dumps(daily, separators=(",", ":"), allow_nan=False))
        # Exclusive creation prevents concurrent setup from overwriting existing inputs.
        created = []
        try:
            for name in names:
                target = dest / name
                with target.open("xb") as f:
                    created.append(target)
                    f.write((stage / name).read_bytes())
        except BaseException:
            for path in created:
                path.unlink(missing_ok=True)
            raise
        print("已写入本地日线及小时线，日线截止", cutoff)


def main():
    parser = argparse.ArgumentParser(description="在本地准备 Fathom 的可选依赖")
    parser.add_argument("--sdk", action="store_true", help="从 NuGet 还原 Windows SDK")
    parser.add_argument("--sdk-file", type=Path, help="使用本地 Microsoft.Web.WebView2 1.0.4402.50 nupkg")
    parser.add_argument("--market", action="store_true", help="从 Yahoo Finance 和 Cboe 获取本地日线、小时线")
    args = parser.parse_args()
    if not (args.sdk or args.sdk_file or args.market):
        parser.error("请选择 --sdk、--sdk-file 或 --market。离线体验请运行 python build.py --demo。")
    if args.sdk or args.sdk_file:
        sdk(args.sdk_file)
    if args.market:
        market()


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, IndexError, subprocess.CalledProcessError, zipfile.BadZipFile) as e:
        raise SystemExit("准备失败 " + str(e)) from None
