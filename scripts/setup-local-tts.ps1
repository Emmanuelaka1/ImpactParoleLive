param(
  [string]$PythonPath = ""
)

$ErrorActionPreference = "Stop"
$TargetDirectory = Join-Path $env:APPDATA "impactparolelive\local-tts"
$ToolsDirectory = Join-Path $env:APPDATA "impactparolelive\local-tts-tools"
$VenvPython = Join-Path $TargetDirectory "Scripts\python.exe"

function Find-Python311 {
  param([string]$ExplicitPath)
  if ($ExplicitPath) {
    if (-not (Test-Path -LiteralPath $ExplicitPath)) {
      throw "Python introuvable : $ExplicitPath"
    }
    return $ExplicitPath
  }
  $launcher = Get-Command py.exe -ErrorAction SilentlyContinue
  if ($launcher) {
    try {
      $resolved = & $launcher.Source -3.11 -c "import sys; print(sys.executable)" 2>$null
    } catch {
      $resolved = ""
    }
    if ($LASTEXITCODE -eq 0 -and $resolved) { return $resolved.Trim() }
  }
  foreach ($name in @("python.exe", "python")) {
    $command = Get-Command $name -ErrorAction SilentlyContinue
    if ($command) {
      $version = & $command.Source -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')"
      if ($LASTEXITCODE -eq 0 -and $version.Trim() -eq "3.11") { return $command.Source }
    }
  }
  return ""
}

$Python = Find-Python311 -ExplicitPath $PythonPath
Write-Host "Environnement local : $TargetDirectory"

if (Test-Path -LiteralPath $VenvPython) {
  Write-Host "Environnement Python existant detecte."
} elseif (-not $Python) {
  $Uv = Join-Path $ToolsDirectory "uv.exe"
  if (-not (Test-Path -LiteralPath $Uv)) {
    Write-Host "Python absent : installation isolee de uv dans $ToolsDirectory"
    New-Item -ItemType Directory -Path $ToolsDirectory -Force | Out-Null
    $Installer = Join-Path ([System.IO.Path]::GetTempPath()) "impactparolelive-uv-installer.ps1"
    Invoke-WebRequest -Uri "https://astral.sh/uv/install.ps1" -OutFile $Installer
    try {
      $env:UV_UNMANAGED_INSTALL = $ToolsDirectory
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Installer
      if ($LASTEXITCODE -ne 0) { throw "Installation de uv impossible." }
    } finally {
      Remove-Item -LiteralPath $Installer -Force -ErrorAction SilentlyContinue
      Remove-Item Env:UV_UNMANAGED_INSTALL -ErrorAction SilentlyContinue
    }
  }
  Write-Host "Telechargement isole de Python 3.11 et creation de l'environnement..."
  & $Uv venv --python 3.11 --python-preference only-managed $TargetDirectory
  if ($LASTEXITCODE -ne 0) { throw "Creation de l'environnement Python gere impossible." }
} elseif (-not (Test-Path -LiteralPath $TargetDirectory)) {
  Write-Host "Python : $Python"
  & $Python -m venv $TargetDirectory
  if ($LASTEXITCODE -ne 0) { throw "Creation de l'environnement Python impossible." }
}

$Uv = Join-Path $ToolsDirectory "uv.exe"
$ChatterboxRevision = "5de7a54aa4e5e2baadb0182dde554908b48b85c2"
$ChatterboxSource = "https://github.com/resemble-ai/chatterbox/archive/$ChatterboxRevision.zip"
Push-Location $TargetDirectory
try {
  $HasV3 = & $VenvPython -c "import inspect; from chatterbox.mtl_tts import ChatterboxMultilingualTTS as C; print('t3_model' in inspect.signature(C.from_pretrained).parameters)" 2>$null
} finally {
  Pop-Location
}
if ($HasV3 -ne "True") {
  Write-Host "Installation de Chatterbox Multilingual V3 (revision officielle $ChatterboxRevision)..."
  if (Test-Path -LiteralPath $Uv) {
    & $Uv pip install --reinstall --python $VenvPython $ChatterboxSource
    if ($LASTEXITCODE -ne 0) { throw "Installation de Chatterbox Multilingual V3 impossible." }
  } else {
    & $VenvPython -m pip install --upgrade pip
    if ($LASTEXITCODE -ne 0) { throw "Mise a jour de pip impossible." }
    & $VenvPython -m pip install --force-reinstall $ChatterboxSource
    if ($LASTEXITCODE -ne 0) { throw "Installation de Chatterbox Multilingual V3 impossible." }
  }
} else {
  Write-Host "Chatterbox Multilingual V3 est deja installe."
}

Push-Location $TargetDirectory
try {
  & $VenvPython -c "import torch; from chatterbox.mtl_tts import ChatterboxMultilingualTTS; print('Chatterbox pret - appareil :', 'cuda' if torch.cuda.is_available() else 'cpu')"
  if ($LASTEXITCODE -ne 0) { throw "La verification de Chatterbox a echoue." }
} finally {
  Pop-Location
}

Write-Host ""
Write-Host "Installation terminee. Redemarre ImpactParoleLive puis ouvre Text to Speech."
Write-Host "Les poids Chatterbox Multilingual V3 seront telecharges lors de la premiere generation."
