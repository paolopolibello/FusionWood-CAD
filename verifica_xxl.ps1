param(
    [Parameter(Mandatory = $true)][string]$XxlPath
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $XxlPath)) {
    Write-Host "ERRORE: File non trovato: $XxlPath" -ForegroundColor Red
    exit 1
}

$full = (Resolve-Path $XxlPath).Path
$stem = [System.IO.Path]::GetFileNameWithoutExtension($full)
$winxiso = "C:\Scm Group\Xilog Plus\Bin\WinXiso.exe"
$lines = Get-Content $full

# Punte REALMENTE montate in C:\Scm Group\Xilog Plus\Job\def.tlg (backup 04/03/2014)
$validF1 = @{
    "4.5" = "P"
    "6"   = "P"
    "8"   = "P"
    "10"  = "L"
    "14"  = "P"
}
$validHoriz = @("8")

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " CONTROLLO ZERO-SCARTI SCM CYFLEX F900 (def.tlg + WinXiso.exe)" -ForegroundColor Cyan
Write-Host " File: $full" -ForegroundColor White
Write-Host "=================================================================" -ForegroundColor Cyan

$dx = 0.0; $dy = 0.0; $dz = 0.0
$bores = 0; $sawMoves = 0; $warnings = 0; $errors = 0
$svgItems = New-Object System.Collections.Generic.List[string]

if ($stem.Contains(".")) {
    Write-Host " [ERRORE] Il nome file contiene un punto '.' extra ('$stem'): WinXiso.exe tronca il .pgm al primo punto!" -ForegroundColor Red
    $errors++
}

function Eval-Coord([string]$expr, [double]$DX, [double]$DY, [double]$DZ) {
    $e = $expr.Replace("DX", "$DX").Replace("DY", "$DY").Replace("DZ", "$DZ")
    try { return [double](Invoke-Expression $e) }
    catch { return [double]::NaN }
}

function Norm-Dia([double]$d) {
    if ([Math]::Abs($d - [Math]::Round($d)) -lt 0.001) { return "$([int][Math]::Round($d))" }
    return ([Math]::Round($d, 1)).ToString([System.Globalization.CultureInfo]::InvariantCulture)
}

foreach ($line in $lines) {
    $t = $line.Trim()
    if ($t -eq "" -or $t.StartsWith(";")) { continue }

    if ($t -match "^H\s+") {
        if ($t -match "\bDX=([\d\.]+)") { $dx = [double]$Matches[1] }
        if ($t -match "\bDY=([\d\.]+)") { $dy = [double]$Matches[1] }
        if ($t -match "\bDZ=([\d\.]+)") { $dz = [double]$Matches[1] }
        Write-Host (" Pannello: DX={0} mm x DY={1} mm x DZ={2} mm" -f $dx, $dy, $dz) -ForegroundColor Green
        if ($dy -gt 923) {
            Write-Host " [ERRORE] DY=$dy mm supera il limite Y=923 mm della Cyflex F900!" -ForegroundColor Red
            $errors++
        }
        if ($t -notmatch "-B") {
            Write-Host " [AVVISO] Header senza -B (i programmi reali della Cyflex F900 usano -B)." -ForegroundColor Yellow
            $warnings++
        }
        if ($t -notmatch "def\.tlg") {
            Write-Host " [AVVISO] Tabella utensili diversa da /`"def.tlg`"." -ForegroundColor Yellow
            $warnings++
        }
    } elseif ($t -match "^XBO\s+" -or $t -match "^XB\s+") {
        $bores++
        if ($t -match "^XB\s+") {
            Write-Host " [AVVISO] Foro #$bores usa XB (su Cyflex F900 e' preferibile XBO)." -ForegroundColor Yellow
            $warnings++
        }
        $face = if ($t -match "\bF=(\d+)") { [int]$Matches[1] } else { 1 }
        $dVal = if ($t -match "\bD=([\d\.]+)") { [double]$Matches[1] } else { 0.0 }
        $dKey = Norm-Dia $dVal
        $tip = if ($t -match '\bN="([A-Za-z]+)"') { $Matches[1].ToUpper() } else { "" }
        $zVal = if ($t -match "\bZ=([\d\.]+)") { [double]$Matches[1] } else { 0.0 }
        $xVal = if ($t -match "\bX=([^\s]+)") { Eval-Coord $Matches[1] $dx $dy $dz } else { [double]::NaN }
        $yVal = if ($t -match "\bY=([^\s]+)") { Eval-Coord $Matches[1] $dx $dy $dz } else { [double]::NaN }

        if ($face -eq 1) {
            if (-not $validF1.ContainsKey($dKey)) {
                Write-Host " [ERRORE] Foro #$bores (F=1): Punta D=$dKey NON montata in def.tlg (reali: 4.5 P, 6 P, 8 P, 10 L, 14 P)" -ForegroundColor Red
                $errors++
            } elseif ($tip -ne "" -and $validF1[$dKey] -ne $tip) {
                Write-Host " [ERRORE] Foro #$bores (F=1): Punta D=$dKey richiede N=`"$($validF1[$dKey])`" in def.tlg (trovato N=`"$tip`")" -ForegroundColor Red
                $errors++
            }
            if ([double]::IsNaN($xVal) -or [double]::IsNaN($yVal) -or $xVal -lt 0 -or $xVal -gt $dx -or $yVal -lt 0 -or $yVal -gt $dy) {
                Write-Host " [ERRORE] Foro #$bores (F=1): X=$xVal Y=$yVal fuori pannello ($dx x $dy)" -ForegroundColor Red
                $errors++
            } else {
                $svgItems.Add("<circle cx='$xVal' cy='$($dy - $yVal)' r='$([Math]::Max($dVal/2, 4))' fill='#2563eb' fill-opacity='0.72' stroke='#0f172a' stroke-width='1.2'/>")
                $svgItems.Add("<text x='$($xVal + 8)' y='$($dy - $yVal - 5)' font-size='11' fill='#1e3a8a'>F1 D$dKey$tip Z$zVal</text>")
            }
            if ($zVal -gt $dz + 3) {
                Write-Host " [AVVISO] Foro #$bores (F=1): Z=$zVal mm supera DZ=$dz mm (passante)." -ForegroundColor Yellow
                $warnings++
            }
        } elseif ($face -in 2, 3) {
            # Convenzione REALE verificata su aimaretti FONDO.pgm / Aimaretti cassone Elemento 1.pgm:
            # F=2 / F=3: X = quota spessore (DZ/2), Y = quota lungo DY
            if ($validHoriz -notcontains $dKey -or ($tip -ne "" -and $tip -ne "P")) {
                Write-Host " [ERRORE] Foro #$bores (F=$face): Punta orizzontale D=$dKey N=`"$tip`" NON montata in def.tlg (solo D=8 N=`"P`")" -ForegroundColor Red
                $errors++
            }
            if ([double]::IsNaN($xVal) -or $xVal -le 2 -or $xVal -ge $dz - 2) {
                Write-Host " [ERRORE] Foro #$bores (F=$face): X=$xVal fuori spessore DZ=$dz mm! (su F=2/3 X deve essere ~DZ/2=$([Math]::Round($dz/2,1)))" -ForegroundColor Red
                $errors++
            }
            if ([double]::IsNaN($yVal) -or $yVal -lt 0 -or $yVal -gt $dy) {
                Write-Host " [ERRORE] Foro #$bores (F=$face): Y=$yVal fuori bordo (0..$dy)" -ForegroundColor Red
                $errors++
            } else {
                if ($face -eq 2) { $svgItems.Add("<line x1='0' y1='$($dy - $yVal)' x2='$zVal' y2='$($dy - $yVal)' stroke='#ea580c' stroke-width='5'/>") }
                if ($face -eq 3) { $svgItems.Add("<line x1='$dx' y1='$($dy - $yVal)' x2='$($dx - $zVal)' y2='$($dy - $yVal)' stroke='#ea580c' stroke-width='5'/>") }
            }
        } elseif ($face -in 4, 5) {
            # Convenzione REALE verificata su aimaretti CAPPELLO FIANCHI.pgm:
            # F=4 / F=5: X = quota lungo DX, Y = quota spessore (DZ/2)
            if ($validHoriz -notcontains $dKey -or ($tip -ne "" -and $tip -ne "P")) {
                Write-Host " [ERRORE] Foro #$bores (F=$face): Punta orizzontale D=$dKey N=`"$tip`" NON montata in def.tlg (solo D=8 N=`"P`")" -ForegroundColor Red
                $errors++
            }
            if ([double]::IsNaN($xVal) -or $xVal -lt 0 -or $xVal -gt $dx) {
                Write-Host " [ERRORE] Foro #$bores (F=$face): X=$xVal fuori bordo (0..$dx)" -ForegroundColor Red
                $errors++
            }
            if ([double]::IsNaN($yVal) -or $yVal -le 2 -or $yVal -ge $dz - 2) {
                Write-Host " [ERRORE] Foro #$bores (F=$face): Y=$yVal fuori spessore DZ=$dz mm! (su F=4/5 Y deve essere ~DZ/2=$([Math]::Round($dz/2,1)))" -ForegroundColor Red
                $errors++
            } else {
                if ($face -eq 4) { $svgItems.Add("<line x1='$xVal' y1='$dy' x2='$xVal' y2='$($dy - $zVal)' stroke='#ea580c' stroke-width='5'/>") }
                if ($face -eq 5) { $svgItems.Add("<line x1='$xVal' y1='0' x2='$xVal' y2='$zVal' stroke='#ea580c' stroke-width='5'/>") }
            }
        }
    } elseif ($t -match "^G0\s+.*T=101" -or $t -match "^G1\s+" -or $t -match "^LONG\s+") {
        $sawMoves++
    }
}

Write-Host " Fori controllati: $bores | Movimenti lama: $sawMoves" -ForegroundColor White
if ($bores -gt 380) {
    Write-Host " [AVVISO] $bores fori superano la soglia sicura di ~380 XBO (rischio .pgm > 64 KB)!" -ForegroundColor Yellow
    $warnings++
}

if ($dx -gt 0 -and $dy -gt 0) {
    $svgPath = [System.IO.Path]::ChangeExtension($full, ".anteprima.svg")
    $pad = 60; $vw = $dx + 2 * $pad; $vh = $dy + 2 * $pad
    $svg = @"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="-$pad -$pad $vw $vh" style="background:#f8fafc;font-family:Consolas,monospace">
  <rect x="0" y="0" width="$dx" height="$dy" fill="#e2c799" stroke="#0f172a" stroke-width="3"/>
  <text x="10" y="-18" font-size="16" font-weight="bold" fill="#0f172a">Cyflex F900 Anteprima: DX=$dx x DY=$dy x DZ=$dz mm (Blu=F1 Verticali, Arancio=F2..F5 Orizzontali)</text>
  $($svgItems -join "`n  ")
</svg>
"@
    Set-Content -Path $svgPath -Value $svg -Encoding UTF8
    Write-Host " [OK] Anteprima visiva 2D salvata: $svgPath" -ForegroundColor Green
}

if (Test-Path $winxiso) {
    Write-Host "`n Compilazione con WinXiso.exe ufficiale SCM..." -ForegroundColor Cyan
    $binDir = Split-Path $winxiso
    $pgm = [System.IO.Path]::ChangeExtension($full, ".pgm")
    if (Test-Path $pgm) { Remove-Item $pgm -Force }
    $p = Start-Process -FilePath $winxiso -ArgumentList "`"$full`" -s" -WorkingDirectory $binDir -PassThru -Wait -NoNewWindow
    if ($p.ExitCode -eq 0 -and (Test-Path $pgm)) {
        $sz = (Get-Item $pgm).Length
        Write-Host " [OK] WinXiso.exe -> $pgm ($sz byte)" -ForegroundColor Green
        if ($sz -gt 65536) {
            Write-Host " [ERRORE] Il file .pgm ($sz byte) supera il limite binario 64 KB di Xilog Plus!" -ForegroundColor Red
            $errors++
        }
    } else {
        Write-Host " [ERRORE] WinXiso.exe codice $($p.ExitCode)" -ForegroundColor Red
        $errors++
    }
} else {
    Write-Host " [AVVISO] WinXiso.exe non trovato in $winxiso" -ForegroundColor Yellow
}

Write-Host "`nESITO FINALE: $errors errori, $warnings avvisi." -ForegroundColor $(if ($errors -eq 0) { "Green" } else { "Red" })
exit $errors
