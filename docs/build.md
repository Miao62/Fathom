# 构建与测试

[返回主页](../README.md) · [使用手册](guide.md) · [代码导览](#代码导览) · [第三方资源](#第三方资源)

所有命令都在仓库根目录运行。网页和桌面版共用同一套 JavaScript 回测引擎。选择需要的构建方式即可。

| 目标 | 需要准备 | 输出 |
| --- | --- | --- |
| 离线演示 | Python 3.10+，只用标准库 | `dist/demo/Fathom.html` |
| 本地行情网页 | Python 3.10+、Node.js 20+，首次准备行情需要联网 | `dist/Fathom.html` |
| Windows 桌面版 | 上述工具、Windows x64、.NET Framework 4.8、WebView2 运行时 | `dist/Fathom.exe` 和 `dist/Fathom.html` |

## 离线演示

```sh
python -X utf8 build.py --demo
```

用近期版本的 Chrome 或 Edge 直接打开 `dist/demo/Fathom.html`。无需开发服务器、浏览器扩展或账户。命令还会生成同一目录下的两份模拟数据供测试读取，网页本身已包含这两份数据。重复生成演示不会读取或改写 `data/` 中的本地行情。

[demo.py](../demo.py) 使用固定随机种子和简化日历构造演示数据。四个代码只用于演示切换标的和信号对齐。样本刻意包含同周买卖、缺失小时线、涨跌方向不同的收益对照等测试场景。模拟版标题、顶栏和导出文件名会标注「模拟」。

## 准备本地行情

仓库未包含行情商的日线、小时线或个人缓存。请在可访问数据提供方、且有权使用相应数据的环境中运行。

```sh
python -X utf8 prepare.py --market
python -X utf8 build.py
```

第一条命令从 Yahoo Finance 请求 VOO、QQQ、BTC-USD 和 VIX 的小时数据以及三种交易标的的日线，从 Cboe 获取 VIX 日收盘值。[日线构建器](../build.py)和[小时线解析器](../src/feed.js)会核验代码、时间、OHLC、成交量及分红。首轮通过后才写入 `data/market.json` 和 `data/intraday.json`。已存在任一文件时会停止，避免覆盖原快照。也可以将自行保留的同格式数据成对放入 `data/`，直接运行第二条命令。

- 生成网页后双击 `dist/Fathom.html`，它会使用构建时的行情。网页不自动刷新行情。
- 已经准备过两份数据时，可用 `python -X utf8 build.py --refresh` 只刷新日线并重建网页。要更新完整快照，先将旧的两份 JSON 一起另存到仓库之外，再重新执行上面两条命令。
- 首次准备使用 UTC 昨日作为日线截止日。来源可能限流、延迟发布、缺行或更改接口。若两只 ETF 与 VIX 尚未同步，请稍后再试。需要先看界面时可独立运行演示。
- 现有 JSON 方案记录策略、区间和交易设置。导入时会按当前数据重算。复现实验时请同时保留当时的行情、方案和导出结果。

## Windows 桌面版

完成上一步的行情准备后，在 Windows x64 上运行以下命令。

```powershell
python -X utf8 prepare.py --sdk
python -X utf8 build_windows.py
```

第一条命令从 NuGet 获取固定版本的 WebView2 SDK，核验包、DLL 和许可文件的 SHA-256，只将三个运行所需的 DLL 写入 `desktop/sdk/`。已有相同的官方包时也可用 `python -X utf8 prepare.py --sdk-file 你的本地文件.nupkg`。SDK 用于编译，运行时则需要 [.NET Framework 4.8](https://dotnet.microsoft.com/download/dotnet-framework/net48) 与 [WebView2 Evergreen x64](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)。构建器使用 Windows 自带的 64 位 C# 编译器。

**启动**　双击 `dist/Fathom.exe`。自编译程序没有代码签名。运行时无需另外安装 Python 或 Node.js，也不需要对外开放本地端口。桌面版会在启动后请求行情，默认每 5 分钟刷新一次。点顶栏行情状态可改为 15 分钟或关闭。需要完全离线时请使用网页。

**可选安装**　在当前 Windows 用户的 PowerShell 里运行 `.\desktop\install.ps1`，脚本会复制默认输出的程序到 `%LOCALAPPDATA%\Programs\Fathom`，并在桌面创建快捷方式。安装新版会替换同一位置的旧版程序并保留一份旧文件备份。脚本不会创建开机启动项。

**本机存储**　为兼容旧版，桌面设置、方案和行情缓存沿用 `%LOCALAPPDATA%\HengCe`。移走 EXE 不会迁移这些数据。离线网页的浏览器存储与桌面版相互独立。可用「保存与导出」中的 JSON 功能转移方案。发布问题报告前请检查是否含有私有策略、金额、用户名或交易记录。

## 测试

默认测试使用固定模拟样本。先构建演示，再运行 Node.js 20+ 和 Python 的测试，独立核算脚本会逐笔比对买卖日期、方向、资金曲线和最大回撤。

```sh
python -X utf8 build.py --demo
node tests/core.test.js
node tests/candles.test.js
node tests/markers.test.js
node tests/hourly.test.js
node tests/research.test.js
node tests/visual.test.js
python -X utf8 tests/crosscheck.py
```

### 浏览器测试

使用本机已经安装的 Chrome 或 Edge。在仓库根目录安装测试用的 Playwright 驱动，不需要额外下载浏览器内核。

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright-core@1.57.0
node tests/browser.cjs
node tests/usability.cjs
node tests/research-browser.cjs
node tests/appearance.cjs
node tests/workbench.cjs
node tests/typography.cjs
node tests/markers.cjs
```

测试默认查找 Windows 版 Chrome。在 PowerShell 里设 `$env:QL_EDGE = '1'` 切换到 Edge。其他安装位置或平台可用 `QL_BROWSER` 指定浏览器可执行文件的绝对路径。测试用独立浏览器配置，不读取日常浏览器中的方案。

外观测试检查两个主题的实际渲染样式，覆盖行情条、分段控件、数字字重、动画偏好，以及八种窗口尺寸下的策略摘要和寻优底栏。字体测试核对首帧画布、浏览器实际采用的字形、数字和符号宽度、30 种桌面宽度与内嵌字体许可。首页测试检查十种尺寸下的实际绘图区高度、合成 K 线、成交、基准对比及散点选择。买卖点测试核对方框和蜡烛之间的留白、实际成交日期、价格、周内双向成交、提示、交易明细和涨跌配色切换。桌面自测的 PNG 截图包含深浅工作台、行情状态、回测设置、条件面板、寻优与仿真。

如需复查原始 1.6.2 历史样本，可在准备好对应快照并执行 `python -X utf8 build.py` 后将 `FATHOM_TEST_DATA` 设置为 `local`。此模式保留原有 2026-12-17 日线样本的固定预期。数据商修订历史、调整可下载范围或更新小时线都可能影响这些用例。常规回归使用默认演示即可。

### Windows 自测

在有写入权限的目录执行，下面的命令将测试文件留在已忽略的 `dist/` 内。离线自测使用独立配置并隐藏运行，不会读取个人方案。

```powershell
Push-Location dist
try {
    $app = Start-Process -FilePath .\Fathom.exe -ArgumentList '--self-test' -WindowStyle Hidden -Wait -PassThru
    if ($app.ExitCode -ne 0) { throw "Fathom 自测失败" }
} finally {
    Pop-Location
}
```

检查新建的 `dist/selftest-*/report.txt`，最后一行应为 `PASS`。同目录还会保存界面截图和测试导出的 JSON、CSV。要额外验证全量更新、增量请求与缓存恢复，将参数改为 `--online-test`。此项需要访问前述行情提供方。

**多核测试**　可选用 `node tests/parallel.cjs 512 8` 在 512 组均线参数上比较一个与八个工作线程。该命令用同一引擎逐组执行完整 BTC 小时线回测，报告启动与预热、三轮耗时、中位数和逐笔成交与统计的校验值。这个脚本独立运行完整明细引擎。桌面研究面板使用 `src/pool.js` 和 `src/research-worker.js` 分发任务，普通工作台点击「运行回测」保持原有流程。桌面自测会在同一小时数据、同一规则下做 512 组单线程和 8 线程测试（处理器不足时跳过后者），校验界面返回的训练排名并记录三次计算耗时。测试速度随处理器、电源模式和负载而变化。

## 代码导览

| 源文件 | 用途 |
| --- | --- |
| `src/visual-rules.js` | 条件与规则公式的双向转换、示例和参数校验 |
| `src/composer.js`、`src/composer.css` | 条件面板、指标选择、即时试算、编辑历史 |
| `src/view.js`、`src/terminal.css` | 外观偏好、行情与策略缩略图、桌面布局 |
| `src/catalog.js` | 指标说明、别名、规则模板 |
| `src/rules.js` | 词法、表达式、变量、参数展开和类型检查 |
| `src/indicators.js` | 指标、数据对齐与持仓条件计算 |
| `src/engine.js` | 日线及小时线成交、资金、分红、统计、信号复核和分段复验 |
| `src/research.js` | 参数枚举、组合、时间窗口、训练榜单、热图、区块抽样、统计 |
| `src/pool.js`、`src/research-worker.js` | 本机工作线程、复用、暂停、续算和进度存档 |
| `src/lab.js`、`src/lab.css`、`src/lab-charts.js` | 研究面板、结果钻取、图表和导出 |
| `src/candles.js` | OHLCV 聚合、实体蜡烛、成交标记、十字线和成交量 |
| `src/charts.js` | 图表缩放与交互、指标叠加、收益与回撤曲线 |
| `src/index.html`、`src/style.css`、`src/app.js` | 页面模板、样式与界面逻辑 |
| `demo.py` | 生成可复现的离线示例与回归样本 |
| `prepare.py` | 按需准备本地行情和 SDK，校验后再写入 |
| `data/market.json` | 资产列依次为日期、开、高、低、收、量、每份分配。VIX 为日期和收盘值 |
| `data/intraday.json`、`src/feed.js` | 小时快照、解析校验、交易日历和 VIX 按时点对齐 |
| `src/live.js`、`desktop/Quotes.cs` | 手动/自动更新、状态、固定行情接口、离线缓存 |
| `desktop/install.ps1` | 当前用户安装、快捷方式及文件校验 |
| `build.py` | 下载、校验和单文件 HTML 构建 |
| `build_windows.py`、`desktop/` | Windows 程序、本地资源、保存对话框、图标生成和独立自测 |

增加新策略可在工作台点选条件或填写公式。永久加入模板可编辑 `src/catalog.js`。新增计算函数还需在 `src/rules.js` 明确参数类型、在 `src/indicators.js` 添加计算及相应测试，最后重新运行构建。

## 第三方资源

- 价格、坐标轴和中文界面使用 IBM Plex Sans 和 Noto Sans SC 的内置子集。详见[字体说明](../fonts/README.md)、[IBM Plex Sans 授权](../fonts/IBM-Plex-Sans-OFL.txt)与 [Noto Sans SC 授权](../fonts/Noto-Sans-SC-OFL.txt)。构建不会安装系统字体。
- 桌面模块使用 [Microsoft.Web.WebView2 1.0.4402.50](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4402.50)。仓库保留其[许可](../desktop/sdk/LICENSE.txt)和[第三方声明](../desktop/sdk/NOTICE.txt)。DLL 按需在本地还原，构建后嵌入桌面程序。
- 这些许可对应各自的第三方资源。仓库没有为 Fathom 项目源码另行指定开源许可证。

[返回主页](../README.md) · [查看使用手册](guide.md)
