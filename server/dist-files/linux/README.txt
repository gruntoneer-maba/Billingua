Billingua server for Linux
==========================

Install (or update):   sudo ./install.sh
Other port:            sudo ./install.sh --port 9000
This computer only:    sudo ./install.sh --local-only

Billingua then runs in the background and starts with the computer.
Open http://localhost:8080 on this computer, or http://<this computer's IP>:8080
from a phone or another PC on the same network.

Settings:   /etc/billingua.env   (then: sudo systemctl restart billingua)
Status:     systemctl status billingua
Logs:       journalctl -u billingua
Uninstall:  sudo /opt/billingua/uninstall.sh

Without installing, you can also just run:  ./billingua-server
(stop it with Ctrl+C).

Your invoices are stored in each browser that uses Billingua, never on this
server. Use Library > Back up in the app to keep copies.
