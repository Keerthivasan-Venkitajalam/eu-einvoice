# powershell -File voice/check.ps1 <folder of 00.wav, 01.wav …> <sentences.txt>   Asks the recogniser of Windows which of the sentences each piece is.
param($dir, $list)
Add-Type -AssemblyName System.Speech
$r = New-Object System.Speech.Recognition.SpeechRecognitionEngine([System.Globalization.CultureInfo]::GetCultureInfo('en-US')); $s = Get-Content $list -Encoding UTF8 | Where-Object { $_ }
$c = New-Object System.Speech.Recognition.Choices; $s | Select-Object -Unique | ForEach-Object { $c.Add($_) }; $g = New-Object System.Speech.Recognition.GrammarBuilder; $g.Culture = $r.RecognizerInfo.Culture; $g.Append($c)
$one = New-Object System.Speech.Recognition.Grammar($g); $free = New-Object System.Speech.Recognition.DictationGrammar
for ($i = 0; $i -lt $s.Count; $i++) { $f = Join-Path $dir ('{0:d2}.wav' -f $i); $r.UnloadAllGrammars(); $r.LoadGrammar($one); $r.SetInputToWaveFile($f); $x = $r.Recognize(); $r.UnloadAllGrammars(); $r.LoadGrammar($free); $r.SetInputToWaveFile($f); $y = $r.Recognize()
  '{0:d2} {1} {2:n2} | {3} | {4}' -f $i, $(if ($x -and $x.Text -eq $s[$i]) { 'yes' } else { 'NO ' }), $x.Confidence, $s[$i], $y.Text }
