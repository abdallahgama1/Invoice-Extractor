Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.Run "cmd /c cd /d """ & scriptDir & "\Backend"" && node server.js", 0, False
WScript.Sleep 2000
WshShell.Run "http://localhost:11440"
