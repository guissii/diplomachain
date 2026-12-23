# Exporte chaque diapositive en image (contrôle visuel) avec Microsoft PowerPoint.
$dir = $PSScriptRoot
$out = "$dir\_tmp"
New-Item -ItemType Directory -Force $out | Out-Null
$app = New-Object -ComObject PowerPoint.Application
try {
    $deck = $app.Presentations.Open("$dir\Soutenance_DiplomaChain.pptx", -1, 0, 0)
    $deck.SaveAs("$out\slides.pdf", 32)
    "$($deck.Slides.Count) diapositives"
    $deck.Close()
} finally {
    $app.Quit()
}
