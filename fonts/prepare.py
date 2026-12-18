"""Optional regeneration of the two embedded OFL subsets.

The regular build uses checked-in WOFF2 files and only the standard library.
To regenerate, install fonttools[woff]==4.69.1 with Brotli 1.2.1, and pass
the directory of the upstream TTFs. See README.md for sources and checksums.
"""
import argparse
from hashlib import sha256
from pathlib import Path

from fontTools import subset
from fontTools.otlLib.builder import buildLookup, buildSingleSubstSubtable
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import otTables as ot
from fontTools.varLib.instancer import instantiateVariableFont

HERE = Path(__file__).resolve().parent
INPUTS = {
    "Figures": ("IBMPlexSans[wdth,wght].ttf", "3b031aa4216174205bd8471f88a49b91f093169e9e87bd5262242bc5967fe2e3"),
    "Han": ("NotoSansSC[wght].ttf", "a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da"),
}


def han_chars():
    # Retain every Han character in the UI, native dialogs and formula examples.
    points = set()
    for folder in ["src", "examples", "desktop"]:
        for path in (HERE.parent / folder).iterdir():
            if path.suffix in {".js", ".cs", ".html", ".css", ".txt"}:
                points.update(ord(c) for c in path.read_text("utf-8-sig") if "\u3400" <= c <= "\u9fff")
    # Also include the first level of GB 2312 for custom names and formulas.
    for hi in range(0xb0, 0xd8):
        for lo in range(0xa1, 0xff):
            char = bytes([hi, lo]).decode("gb2312", errors="ignore")
            if char:
                points.add(ord(char))
    points.update(map(ord, "择时荟萃止盈止损净值震荡追踪仓位杠杆波动率跨市套利轮动回撤择股超买超卖海龟斐波那契夏普索提诺卡玛纳斯达克标普道琼斯恒生沪深港美股"))
    return points


def character_set(style, cmap):
    if style == "Han":
        core = han_chars()
        if core - cmap.keys():
            raise ValueError("Missing Han characters: " + "".join(map(chr, sorted(core - cmap.keys()))))
        return core | set(range(0x3000, 0x3040)) | set(range(0xff01, 0xff60)) | {0xffe5}
    return (set(range(32, 127)) | set(range(160, 384)) | set(range(0x2000, 0x2070))
            | {0x20ac, 0x2212, 0x2265, 0x2264, 0x2260, 0x221e})


def financial_minus(font):
    # Opt-in only for signed values. Keep dates, source, clipboard, CSV and
    # screen-reader text as authored. Plex has a minus matching the plus width.
    cmap = font.getBestCmap()
    advances = font["hmtx"]
    assert len({advances[cmap[ord(c)]][0] for c in "+−0123456789"}) == 1
    sub = buildSingleSubstSubtable({cmap[ord("-")]: cmap[ord("−")]})
    table = font["GSUB"].table
    features = table.FeatureList.FeatureRecord
    assert all(r.FeatureTag < "ss20" for r in features)
    record = ot.FeatureRecord()
    record.FeatureTag = "ss20"
    record.Feature = ot.Feature()
    record.Feature.FeatureParams = None
    record.Feature.LookupListIndex = [len(table.LookupList.Lookup)]
    record.Feature.LookupCount = 1
    table.LookupList.Lookup.append(buildLookup([sub]))
    table.LookupList.LookupCount = len(table.LookupList.Lookup)
    features.append(record)
    table.FeatureList.FeatureCount = len(features)
    for script in table.ScriptList.ScriptRecord:
        for lang in [script.Script.DefaultLangSys, *(r.LangSys for r in script.Script.LangSysRecord)]:
            if lang:
                lang.FeatureIndex.append(len(features) - 1)
                lang.FeatureCount = len(lang.FeatureIndex)


def rename(font, style):
    # Give modified fonts their own family names, including the variable font
    # prefix. Preserve the upstream copyright, designer and license entries.
    name = font["name"]
    if "STAT" in font:
        del font["STAT"]
    font["fvar"].instances = []
    weight_id = font["fvar"].axes[0].axisNameID
    assert font["fvar"].axes[0].axisTag == "wght"
    for i in (1, 2, 3, 4, 6, 16, 17, 18, 20, 21, 22, 25):
        name.removeNames(nameID=i)
    name.names = [r for r in name.names if r.nameID < 256 or r.nameID == weight_id]
    for i, value in {1: "Fathom " + style, 2: "Regular", 3: "1.000;Fathom" + style + ";1",
                     4: "Fathom " + style, 6: "Fathom" + style + "-Regular", 25: "Fathom" + style,
                     weight_id: "Weight"}.items():
        name.setName(value, i, 3, 1, 0x409)


def prepare(source_dir, style):
    filename, digest = INPUTS[style]
    path = source_dir / filename
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError("Unexpected font source " + filename)
    font = TTFont(path, recalcTimestamp=False)
    options = subset.Options()
    options.recalc_timestamp = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 25]
    options.name_languages = [0x409]
    options.layout_features = ["ccmp", "locl", "rvrn"]
    if style == "Figures":
        options.layout_features.extend(["kern", "liga"])
    sub = subset.Subsetter(options=options)
    cmap = font.getBestCmap()
    sub.populate(unicodes=character_set(style, cmap) & cmap.keys())
    sub.subset(font)
    if style == "Figures":
        font = instantiateVariableFont(font, {"wdth": 100}, inplace=True)
        financial_minus(font)
    rename(font, style)
    font.flavor = "woff2"
    dest = HERE / ("Fathom" + style + ".woff2")
    font.save(dest)
    print(dest.name, len(TTFont(dest).getBestCmap()), "characters", sha256(dest.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path)
    args = parser.parse_args()
    for style in INPUTS:
        prepare(args.sources, style)
