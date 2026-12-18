"""Build a standalone x64 WinForms desktop EXE from the local project and the pinned SDK."""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import gzip
import hashlib
import os
import subprocess
import sys

HERE = Path(__file__).resolve().parent
DESKTOP = HERE / 'desktop'
SDK = DESKTOP / 'sdk'
NAME = 'Fathom'
# Extracted unmodified from the official Microsoft.Web.WebView2 1.0.4402.50 NuGet package.
CHECKSUMS = {
    'Microsoft.Web.WebView2.Core.dll': 'E0D7CE1A7CD11F5BA3CA15986EEF8FEE405B40B72AA69D0FA98030BAA910B9E7',
    'Microsoft.Web.WebView2.WinForms.dll': '8427511721A4CB7ADA8D0E4466A46EF34106A20F9DFDF51F3FF0B12D969EC494',
    'WebView2Loader.dll': 'AAB9CEDC175F7C4173A864E4D8B5708CCDE7A2BD5FD07EA7365E85944E6AAFF3',
    'LICENSE.txt': '0AF8F1B807512AAE39C2AC1AA4D0CAE65CABECB6FD554B8439A5162A0D6ECA55',
    'NOTICE.txt': '106423785C5B7EBA0A8E61D1837F2132E9C828E20AD530F565D981C1DF60DD90',
}


def main():
    parser = argparse.ArgumentParser(description='构建离线网页和 Windows x64 桌面版')
    parser.add_argument('--refresh', action='store_true', help='构建前从行情源更新历史日线')
    parser.add_argument('--out-dir', type=Path, default=HERE/'dist', help='输出目录，默认为项目内的 dist')
    args = parser.parse_args()
    out = args.out_dir.resolve()
    csc = Path(os.environ.get("WINDIR", r"C:\Windows")) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    if not csc.is_file():
        raise SystemExit('需要 Windows x64 及 .NET Framework 4.8 的 C# 编译器。')
    for name, digest in CHECKSUMS.items():
        if not (SDK/name).is_file() or hashlib.sha256((SDK/name).read_bytes()).hexdigest().upper() != digest:
            raise SystemExit('SDK 文件缺失或校验失败，请先运行 python prepare.py --sdk 还原 ' + name)
    icon = DESKTOP/'Fathom.ico'
    if not icon.is_file():
        subprocess.run([sys.executable, str(DESKTOP/'icon.py')], check=True)
    out.mkdir(parents=True, exist_ok=True)
    target = out/(NAME+'.exe')
    cmd = [sys.executable, '-X', 'utf8', str(HERE/'build.py'), '--output', str(out/(NAME+'.html'))]
    if args.refresh:
        cmd.append('--refresh')
    built = subprocess.run(cmd, capture_output=True, encoding='utf8')
    print(built.stdout, end='')
    if built.returncode:
        raise SystemExit(built.stderr or 'HTML 打包失败')
    with TemporaryDirectory(dir=out, prefix='hengce-build-') as directory:
        tmp = Path(directory)
        page = (out/(NAME+'.html')).read_bytes()
        (tmp/'app.gz').write_bytes(gzip.compress(page, compresslevel=9, mtime=0))
        # Use relative resource paths so a comma in a user's parent folder does not confuse csc.
        for name in CHECKSUMS:
            (tmp/name).write_bytes((SDK/name).read_bytes())
        flags = [
            '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/debug-', '/codepage:65001',
            '/utf8output', '/warn:4', '/win32icon:'+str(icon), '/win32manifest:'+str(DESKTOP/'app.manifest'),
            '/out:'+target.name, '/reference:System.dll', '/reference:System.Drawing.dll', '/reference:System.Net.Http.dll',
            '/reference:System.Windows.Forms.dll', '/reference:System.Core.dll',
            '/reference:Microsoft.Web.WebView2.Core.dll', '/reference:Microsoft.Web.WebView2.WinForms.dll',
            '/resource:app.gz,app.gz', *['/resource:'+name+','+name for name in CHECKSUMS],
            *[str(p) for p in sorted(DESKTOP.glob('*.cs'))],
        ]
        env = dict(os.environ, TMP=str(tmp), TEMP=str(tmp))
        result = subprocess.run([str(csc), *flags], cwd=tmp, env=env, capture_output=True,
                                encoding='utf8', errors='replace')
        if result.stdout or result.stderr:
            print(result.stdout+result.stderr)
        if result.returncode:
            raise SystemExit('桌面版编译失败')
        try:
            (tmp/target.name).replace(target)
        except PermissionError:
            raise SystemExit('无法写入 EXE。请先关闭运行中的 Fathom 桌面版，再运行 python build_windows.py。')
        print('桌面版', target, target.stat().st_size, 'bytes')
        print('SHA256', hashlib.sha256(target.read_bytes()).hexdigest())


if __name__ == '__main__':
    main()
