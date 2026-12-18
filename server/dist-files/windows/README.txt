Billingua server for Windows
============================

Install (or update): double-click install.bat and allow the Windows prompt.

Billingua then runs in the background as a Windows service and starts with
the computer. A "Billingua" shortcut appears on the desktop and in the Start
menu. From a phone or another PC on the same network, open
http://<this PC's IP address>:8080 (the installer shows the address).

Other port or this PC only: open PowerShell as administrator in this folder and run
  .\install.ps1 -Port 9000
  .\install.ps1 -LocalOnly

Windows may warn that the program is from an unknown publisher, because it
is not code-signed. Click "More info" and then "Run anyway".

Uninstall: Settings > Apps > Billingua > Uninstall, or double-click uninstall.bat.
Log file:  C:\ProgramData\Billingua\billingua.log

Without installing, you can also just double-click billingua-server.exe and
open http://localhost:8080 while its window is open.

Your invoices are stored in each browser that uses Billingua, never on this
server. Use Library > Back up in the app to keep copies.
