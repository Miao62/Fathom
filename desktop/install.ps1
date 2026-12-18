# Run with PowerShell under the intended Windows user. No startup item or machine-wide install.
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$label = 'Fathom'
$source = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..\dist\$label.exe")).ProviderPath
$local = [Environment]::GetFolderPath('LocalApplicationData')
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
if ([string]::IsNullOrWhiteSpace($local) -or [string]::IsNullOrWhiteSpace($desktop) -or
    -not (Test-Path -LiteralPath $desktop -PathType Container) -or $local.Contains('#!sandbox')) {
    throw '请在本机当前 Windows 用户下运行安装脚本。'
}
$destination = [IO.Path]::GetFullPath((Join-Path $local 'Programs\Fathom'))
$binary = Join-Path $destination "$label.exe"
$link = Join-Path $desktop "$label.lnk"
$sourceInfo = (Get-Item -LiteralPath $source).VersionInfo
if ($sourceInfo.ProductName -ne 'Fathom' -or $sourceInfo.OriginalFilename -ne "$label.exe") {
    throw '找不到对应版本的 Fathom 桌面程序。'
}
$hash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
$windowsShell = New-Object -ComObject WScript.Shell
if (Test-Path -LiteralPath $link) {
    $existing = $windowsShell.CreateShortcut($link)
    if ($existing.TargetPath -ne $binary -or $existing.Arguments -ne '') {
        throw "桌面已有不同用途的同名快捷方式，已保留 $link"
    }
}
if (Test-Path -LiteralPath $destination) {
    $info = Get-Item -LiteralPath $destination
    if (-not $info.PSIsContainer -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw '目标应用目录不可用。'
    }
} else {
    [void][IO.Directory]::CreateDirectory($destination)
}
if (Test-Path -LiteralPath $binary) {
    $current = Get-Item -LiteralPath $binary
    if (($current.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $current.VersionInfo.ProductName -ne 'Fathom') {
        throw "已有其他文件占用 $binary"
    }
    if ([Version]$current.VersionInfo.FileVersion -gt [Version]$sourceInfo.FileVersion) {
        throw '本机已安装更新版本，已保留。'
    }
}
$identical = (Test-Path -LiteralPath $binary -PathType Leaf) -and
    ((Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash -eq $hash)
if (-not $identical) {
    $staging = Join-Path $destination ("update-" + [guid]::NewGuid().ToString("N") + ".tmp")
    [IO.File]::Copy($source,$staging,$false)
    if ((Get-FileHash -LiteralPath $staging -Algorithm SHA256).Hash -ne $hash) { throw '安装文件复制校验失败。' }
    if (Test-Path -LiteralPath $binary) {
        [IO.File]::Replace($staging,$binary,(Join-Path $destination "previous-$([guid]::NewGuid().ToString('N')).bak"))
    } else {
        [IO.File]::Move($staging,$binary)
    }
}
$shortcut = $windowsShell.CreateShortcut($link)
$shortcut.TargetPath = $binary
$shortcut.WorkingDirectory = $destination
$shortcut.Description = 'Fathom · 行情与策略回测'
$shortcut.IconLocation = "$binary,0"
$shortcut.WindowStyle = 1
$shortcut.Save()

$check = $windowsShell.CreateShortcut($link)
if ($check.TargetPath -ne $binary -or $check.Arguments -ne '' -or $check.WorkingDirectory -ne $destination) {
    throw '快捷方式校验失败。'
}
if ((Get-FileHash -LiteralPath $check.TargetPath -Algorithm SHA256).Hash -ne $hash) { throw '安装后校验失败。' }
[PSCustomObject]@{
    Version = (Get-Item -LiteralPath $binary).VersionInfo.FileVersion
    DesktopShortcut = (Get-Item -LiteralPath $link).FullName
    Application = $check.TargetPath
    SHA256 = $hash
}
