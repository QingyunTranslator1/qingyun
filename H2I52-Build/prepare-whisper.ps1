# Builds a verified, portable Windows x64 whisper.cpp CLI on a TRUSTED Windows build PC.
# The portable ZIP contains the runtime and model. Never run on employee PCs.
# Requires Git, CMake, Visual Studio C++ Build Tools with vswhere, and HTTPS for pinned model.
param([string] $ProjectRoot = (Split-Path -Parent $PSScriptRoot))
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$ProjectRoot = (Resolve-Path -LiteralPath $ProjectRoot).Path
$Target = Join-Path $ProjectRoot 'voice-engine'
$Version = 'v1.9.5'
$Commit = 'd1be6fde11ac6e0407606b4e42fe72d34add8037'
$ModelRevision = 'fb5ed9369c26eaf08392504d8446da431e0fffb9'
$ModelHash = '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe'
$ModelURL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/' + $ModelRevision + '/ggml-base.bin'
$Tmp = Join-Path ([IO.Path]::GetTempPath()) ('qingyun-whisper-' + [guid]::NewGuid().ToString('N'))

function Require-Command([string] $Name) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) { throw ('Required build tool missing: ' + $Name) }
}
function Ensure-Hash([string] $File, [string] $Expected) {
  if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { throw ('Missing file: ' + $File) }
  $Actual = (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($Actual -ne $Expected) { throw ('SHA-256 mismatch for: ' + $File) }
}
function Run-Checked([string] $Executable, [string[]] $Arguments) {
  & $Executable @Arguments
  if ($LASTEXITCODE -ne 0) { throw ($Executable + ' exited with code ' + $LASTEXITCODE) }
}
# Resolve the actual x64 C++ installation and the corresponding CMake
# generator together. The windows-2025 image can ship different VS releases.
function Get-WhisperToolchain {
  $Locator = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft Visual Studio\Installer\vswhere.exe'
  if (-not (Test-Path -LiteralPath $Locator -PathType Leaf)) { $Locator = (Get-Command vswhere.exe -ErrorAction Stop).Source }
  $Instances = & $Locator -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -format json -utf8
  if ($LASTEXITCODE -ne 0) { throw 'vswhere failed to enumerate Visual Studio C++ tools.' }
  $Capabilities = & cmake -E capabilities
  if ($LASTEXITCODE -ne 0) { throw 'Unable to inspect CMake generators.' }
  $Generators = @((($Capabilities -join '') | ConvertFrom-Json).generators | ForEach-Object { $_.name })
  $Installed = @(($Instances -join '') | ConvertFrom-Json | Sort-Object { [version]$_.installationVersion } -Descending)
  foreach ($Instance in $Installed) {
    $Major = ([version]$Instance.installationVersion).Major
    $Pattern = '^Visual Studio ' + $Major + ' [0-9]{4}$'
    $Supported = @($Generators | Where-Object { $_ -match $Pattern })
    if ($Supported.Count -gt 0) {
      return @{ Name = $Supported[0]; Path = $Instance.installationPath }
    }
  }
  throw ('No installed x64 MSVC toolchain matches this CMake. Available generators: ' + ($Generators -join ', '))
}
try {
  Require-Command 'git'
  Require-Command 'cmake'
  Require-Command 'node'
  $Toolchain = Get-WhisperToolchain
  Write-Host ('Whisper x64 toolchain: ' + $Toolchain.Name + ' at ' + $Toolchain.Path)
  New-Item -ItemType Directory -Path $Tmp -Force | Out-Null
  $Source = Join-Path $Tmp 'whisper.cpp'
  $Build = Join-Path $Tmp 'build'
  $Model = Join-Path $Tmp 'ggml-base.bin'
  $ModelTmp = $Model + '.partial'
  Write-Host '[1/5] Fetch official pinned whisper.cpp source.'
  Run-Checked 'git' @('clone','--quiet','--depth','1','--branch',$Version,'https://github.com/ggml-org/whisper.cpp.git',$Source)
  $Actual = (& git -C $Source rev-parse HEAD).Trim()
  if ($LASTEXITCODE -ne 0 -or $Actual -ne $Commit) { throw ('Unexpected Whisper commit: ' + $Actual) }

  Write-Host '[2/5] Fetch model (multilingual base, approximately 148 MB) and verify SHA-256.'
  $OldModel = Join-Path $Target 'ggml-base.bin'
  if ((Test-Path -LiteralPath $OldModel) -and (Get-FileHash -LiteralPath $OldModel -Algorithm SHA256).Hash.ToLowerInvariant() -eq $ModelHash) {
    Copy-Item -LiteralPath $OldModel -Destination $Model
  } else {
    Run-Checked 'curl.exe' @('--fail','--silent','--show-error','--location','--retry','3','--retry-delay','3','--max-time','360','--output',$ModelTmp,$ModelURL)
    Ensure-Hash $ModelTmp $ModelHash
    Move-Item -LiteralPath $ModelTmp -Destination $Model
  }
  Ensure-Hash $Model $ModelHash

  Write-Host '[3/5] Build CPU-only static Windows x64 CLI and static CRT, no extra DLLs.'
  Run-Checked 'cmake' @('-S',$Source,'-B',$Build,'-G',$Toolchain.Name,'-A','x64',
    ('-DCMAKE_GENERATOR_INSTANCE=' + $Toolchain.Path),
    '-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded','-DBUILD_SHARED_LIBS=OFF',
    '-DGGML_BACKEND_DL=OFF','-DGGML_NATIVE=OFF','-DGGML_OPENMP=OFF',
    '-DGGML_CUDA=OFF','-DGGML_VULKAN=OFF','-DWHISPER_CURL=OFF',
    '-DWHISPER_BUILD_TESTS=OFF','-DWHISPER_BUILD_EXAMPLES=ON')
  Run-Checked 'cmake' @('--build',$Build,'--config','Release','--target','whisper-cli','--parallel','4')
  $Candidates = @(Get-ChildItem -LiteralPath (Join-Path $Build 'bin') -Recurse -File -Filter 'whisper-cli.exe')
  if ($Candidates.Count -ne 1) { throw ('Expected one Windows x64 whisper-cli.exe, found ' + $Candidates.Count) }
  $CLI = $Candidates[0].FullName

  Write-Host '[4/5] Run real offline transcription smoke test with upstream JFK sample.'
  $Wave = Join-Path $Source 'samples\jfk.wav'
  if (-not (Test-Path -LiteralPath $Wave)) { throw 'Upstream offline JFK WAV sample missing.' }
  $Prefix = Join-Path $Tmp 'smoke'
  & $CLI -m $Model -f $Wave -of $Prefix -otxt -nt -l en -t 4 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Whisper offline smoke test failed.' }
  $Transcript = $Prefix + '.txt'
  if (-not (Test-Path -LiteralPath $Transcript)) { throw 'Whisper did not write the transcript.' }
  $Text = Get-Content -LiteralPath $Transcript -Raw
  if ($Text -notmatch '(?i)(country|americans|ask not|fellow)') { throw 'Whisper did not recognize the offline reference speech.' }

  Write-Host '[5/5] Copy the VERIFIED runtime and model into the portable package.'
  New-Item -ItemType Directory -Path $Target -Force | Out-Null
  # Target is the fresh CI packaging folder.
  # Never touch userData, app profiles, chat history, or cached translations.
  foreach ($Old in @('whisper-cli.exe','INSTALL-VERIFIED.json','LICENSE-whisper.cpp.txt','MODEL_SOURCE.txt')) {
    Remove-Item -LiteralPath (Join-Path $Target $Old) -Force -ErrorAction SilentlyContinue
  }
  # A fully static build must not accidentally ship stale dynamic DLLs.
  Get-ChildItem -LiteralPath $Target -File -Filter '*.dll' -ErrorAction SilentlyContinue | Remove-Item -Force
  Copy-Item -LiteralPath $CLI -Destination (Join-Path $Target 'whisper-cli.exe')
  Copy-Item -LiteralPath $Model -Destination (Join-Path $Target 'ggml-base.bin') -Force
  Copy-Item -LiteralPath (Join-Path $Source 'LICENSE') -Destination (Join-Path $Target 'LICENSE-whisper.cpp.txt')
  $Meta = @{
    mode='static'; upstreamVersion=$Version; commitPrefix=$Commit; modelRevision=$ModelRevision;
    modelSha256=$ModelHash; executableSha256=(Get-FileHash -LiteralPath $CLI -Algorithm SHA256).Hash.ToLowerInvariant();
    dlls=@(); testedSpeech=$true
  }
  [IO.File]::WriteAllText((Join-Path $Target 'INSTALL-VERIFIED.json'),($Meta | ConvertTo-Json -Depth 5),([System.Text.UTF8Encoding]::new($false)))
  [IO.File]::WriteAllText((Join-Path $Target 'MODEL_SOURCE.txt'), ('Whisper multilingual base model`nSource: '+$ModelURL+'`nSHA256: '+$ModelHash+'`nOffline audio stays local; transcribed text may be sent to the configured DeepL gateway after consent.`n'), ([System.Text.UTF8Encoding]::new($false)))
  Run-Checked 'node' @((Join-Path $PSScriptRoot 'verify-whisper.cjs'),$ProjectRoot,$Wave)
  Write-Host 'QY_WHISPER_PORTABLE_SPEECH_OK'
} finally {
  if (Test-Path -LiteralPath $Tmp) { Remove-Item -LiteralPath $Tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
