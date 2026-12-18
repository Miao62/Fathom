# Fathom 内置字体

网页与桌面程序使用同一组 WOFF2 文件。常规构建只读取现有文件并按 SHA-256 校验，不需要联网或额外安装字体。原字体的版权与许可文件在此目录中，程序内也可从「使用说明 → 字体与许可」打开。

| 内置字体 | 上游与许可 | 本项目的调整 |
| --- | --- | --- |
| Fathom Figures | [IBM Plex Sans 3.201](https://github.com/google/fonts/tree/main/ofl/ibmplexsans) · [SIL OFL 1.1](IBM-Plex-Sans-OFL.txt) | 保留拉丁字母、数字、货币与常用符号，固定标准字宽，保留可变字重。数字默认等宽。在数值处开启的 ss20 使用减号绘制连字符，与加号同宽。 |
| Fathom Han | [Noto Sans SC 2.004](https://github.com/google/fonts/tree/main/ofl/notosanssc) · [SIL OFL 1.1](Noto-Sans-SC-OFL.txt) | 保留 GB 2312 一级汉字、源代码与示例所用汉字、部分金融用字及全角标点，保留可变字重。 |

修改后的字体子集已更名，原有版权、设计方和许可元数据保留。界面仅在有符号读数中使用 ss20，日期和公式中的连字符无需转换。中文生僻字、扩展字符及少量特殊符号使用系统字体。公式编辑器优先使用本机等宽字体。

## 可选的字库重建

仅在更换字体或补充字形时需要。将以下两个原始文件放在同一个目录内。上游文件若已更新，请使用与下列指纹相符的历史版本。

- [IBMPlexSans[wdth,wght].ttf](https://raw.githubusercontent.com/google/fonts/main/ofl/ibmplexsans/IBMPlexSans%5Bwdth%2Cwght%5D.ttf)<br>
  `3b031aa4216174205bd8471f88a49b91f093169e9e87bd5262242bc5967fe2e3`
- [NotoSansSC[wght].ttf](https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf)<br>
  `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`

从项目根目录运行，最后一个参数是上游文件所在目录。

```powershell
python -m pip install fonttools==4.69.1 Brotli==1.2.1
python -X utf8 fonts/prepare.py ./original-fonts
```

核对脚本输出后，如有变动，同步更新 `build.py` 中的 `FONT_FILES`。再运行 `python -X utf8 build.py` 和 `node tests/typography.cjs` 验证内置字体、符号对齐与两份许可。
