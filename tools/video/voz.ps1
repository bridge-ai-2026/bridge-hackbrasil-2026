$ErrorActionPreference = 'Stop'
if (-not $env:BRIDGE_VIDEO_WORK) { throw 'Defina BRIDGE_VIDEO_WORK para a pasta de produção.' }
$work = [IO.Path]::GetFullPath($env:BRIDGE_VIDEO_WORK)
New-Item -ItemType Directory -Path $work -Force | Out-Null
Set-Location -LiteralPath $work
New-Item -ItemType Directory -Path 'voz' -Force | Out-Null
$voice = New-Object -ComObject SAPI.SpVoice
$voice.Voice = @($voice.GetVoices() | Where-Object { $_.GetDescription() -like '*Maria*' })[0]
$voice.Rate = 0
$voice.Volume = 100
$scenes = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'cenas.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$index = 0
foreach ($scene in $scenes) {
  foreach ($phrase in $scene[2]) {
    $index++
    $path = Join-Path (Join-Path $work 'voz') ('fala-{0:d2}.wav' -f $index)
    $stream = New-Object -ComObject SAPI.SpFileStream
    $stream.Format.Type = 22
    $stream.Open($path, 3, $false)
    $voice.AudioOutputStream = $stream
    $spoken = $phrase.Replace('A Bridge', 'A Brídji').Replace('Bridge.', 'Brídji.')
    [void]$voice.Speak($spoken, 0)
    $stream.Close()
  }
}
Write-Output ('Voz ' + $voice.Voice.GetDescription() + ', frases ' + $index)