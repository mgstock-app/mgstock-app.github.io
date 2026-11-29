Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
folder = fs.GetParentFolderName(WScript.ScriptFullName)
For Each ambiente In Array("produccion", "prueba")
  If fs.FileExists(sh.ExpandEnvironmentStrings("%USERPROFILE%") & "\.gestlok-wai-local-" & ambiente & "\equipo.private.json") Then
    sh.Run Chr(34) & folder & "\node.exe" & Chr(34) & " " & Chr(34) & folder & "\local-service.mjs" & Chr(34) & " " & ambiente, 0, False
  End If
Next
