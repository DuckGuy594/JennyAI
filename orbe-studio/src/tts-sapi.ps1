param(
  [switch]$List,
  [string]$TextPath = "",
  [string]$OutPath = "",
  [string]$Voice = "",
  [int]$Rate = 0
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

Add-Type -AssemblyName System.Speech

function Get-InstalledVoiceList {
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  try {
    return @($synth.GetInstalledVoices() | ForEach-Object {
      [pscustomobject]@{
        name = $_.VoiceInfo.Name
        culture = $_.VoiceInfo.Culture.Name
        gender = $_.VoiceInfo.Gender.ToString()
        enabled = [bool]$_.Enabled
      }
    })
  } finally {
    $synth.Dispose()
  }
}

if ($List) {
  $voices = @(Get-InstalledVoiceList)
  if ($voices.Count -eq 0) {
    Write-Output "[]"
  } else {
    Write-Output (ConvertTo-Json -InputObject $voices -Compress)
  }
  exit 0
}

if ([string]::IsNullOrWhiteSpace($TextPath) -or [string]::IsNullOrWhiteSpace($OutPath)) {
  [Console]::Error.WriteLine("TextPath e OutPath sao obrigatorios")
  exit 2
}
if (-not (Test-Path -LiteralPath $TextPath)) {
  [Console]::Error.WriteLine("arquivo de texto nao encontrado")
  exit 2
}

$text = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $TextPath), [Text.UTF8Encoding]::new($false))
if ([string]::IsNullOrWhiteSpace($text)) {
  [Console]::Error.WriteLine("texto vazio")
  exit 3
}

$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $installed = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled })

  if ($Voice) {
    $match = $installed | Where-Object { $_.VoiceInfo.Name -eq $Voice } | Select-Object -First 1
    if (-not $match) {
      [Console]::Error.WriteLine("voz nao encontrada")
      exit 4
    }
    $synth.SelectVoice($match.VoiceInfo.Name)
  } else {
    $pt = @($installed | Where-Object { $_.VoiceInfo.Culture.Name -like "pt-BR*" })
    if ($pt.Count -eq 0) {
      [Console]::Error.WriteLine("nenhuma voz pt-BR instalada")
      exit 5
    }
    $female = @($pt | Where-Object { $_.VoiceInfo.Gender -eq [System.Speech.Synthesis.VoiceGender]::Female })
    $chosen = if ($female.Count -gt 0) { $female[0] } else { $pt[0] }
    $synth.SelectVoice($chosen.VoiceInfo.Name)
  }

  $synth.Rate = [Math]::Max(-10, [Math]::Min(10, $Rate))
  $synth.SetOutputToWaveFile($OutPath)
  $synth.Speak($text)
} finally {
  $synth.Dispose()
}
