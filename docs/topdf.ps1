# Met à jour la table des matières et exporte le rapport en PDF avec Microsoft Word.
$dir = $PSScriptRoot
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
    foreach ($name in 'Rapport_DiplomaChain', 'Dossier_conception_J1') {
        $doc = $word.Documents.Open("$dir\$name.docx")
        foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
        $doc.Save()
        $doc.ExportAsFixedFormat("$dir\$name.pdf", 17)
        "$name : $($doc.ComputeStatistics(2)) pages"
        $doc.Close($false)
    }
} finally {
    $word.Quit()
}
