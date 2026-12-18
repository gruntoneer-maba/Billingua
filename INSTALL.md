# Installing Billingua

Billingua runs in a web browser. You can install it in three ways:

| You want… | Do this |
|---|---|
| Billingua on one PC, or on a server that everyone in the office or at home can open | **Install the Billingua server** (Windows or Linux, below) |
| Just to try it out | Download the server and double-click it (Windows) or run `./billingua-server` (Linux) without installing |
| To change the code | See [For developers](#for-developers) |

Your invoices never go to the server. Each browser keeps its own invoices, so use **Library → Back up** in the app now and then.

## Downloads

Pick the download for your computer. If no release has been published yet, build all four with `sh server/build.sh` (see [For developers](#for-developers)).

| Computer | Download |
|---|---|
| Windows PC (almost all) | `billingua-server-<version>-windows-x64.zip` |
| Windows on ARM (Surface Pro X, Snapdragon laptops) | `billingua-server-<version>-windows-arm64.zip` |
| Linux PC or server | `billingua-server-<version>-linux-x64.tar.gz` |
| Raspberry Pi (64-bit) or another ARM Linux box | `billingua-server-<version>-linux-arm64.tar.gz` |

## Windows

1. Download the Windows zip, right-click it and choose **Extract All**.
2. Open the extracted folder and double-click **install.bat**.
3. Click **Yes** when Windows asks for permission. If Windows says it "protected your PC", click **More info**, then **Run anyway**. The warning appears because the program is not code-signed.
4. Billingua opens in your browser. The installer also adds a **Billingua** shortcut to the desktop and the Start menu.

Billingua now runs in the background and starts by itself with Windows. To open it from a phone or another PC, use the address the installer shows. It looks like `http://192.168.1.20:8080`.

- **Another port, or this PC only:** open PowerShell as administrator in the extracted folder and run `.\install.ps1 -Port 9000` or `.\install.ps1 -LocalOnly`.
- **Update:** run the new version's install.bat. It replaces the old one.
- **Uninstall:** go to Settings → Apps → Billingua → Uninstall.

## Linux

```sh
tar xzf billingua-server-*-linux-x64.tar.gz
cd billingua-server-*-linux-x64
sudo ./install.sh
```

The installer copies Billingua to `/opt/billingua`, sets it up as a systemd service that starts at boot, and opens the port in ufw or firewalld if one of them is active. It then prints the addresses to open.

- **Another port, or this computer only:** `sudo ./install.sh --port 9000` or `sudo ./install.sh --local-only`
- **Settings:** edit `/etc/billingua.env`, then run `sudo systemctl restart billingua`
- **Status and logs:** `systemctl status billingua` and `journalctl -u billingua`
- **Update:** run the new version's `install.sh`.
- **Uninstall:** `sudo /opt/billingua/uninstall.sh`

The service runs as an unprivileged throwaway user with a read-only view of the system.

## Using it from phones and other computers

Any device on the same network can open the address the installer shows. Everything works in the browser.

To **install it as an app** or **use it offline** on a device, browsers need HTTPS, unless the device is the computer running the server (`http://localhost` counts as secure). If you have a certificate for the server, point Billingua at it:

- Linux: set `BILLINGUA_CERT` and `BILLINGUA_KEY` in `/etc/billingua.env`.
- Windows: start the program with `-cert` and `-key`.

You can also put Billingua behind a reverse proxy you already run, such as Caddy, nginx or Traefik.

Don't expose Billingua directly to the internet without HTTPS. It stores nothing, but HTTPS stops anyone from tampering with the app on the way to the browser.

## Server options

`billingua-server` accepts these options. Each one can also be set with the environment variable shown.

| Option | Variable | Default | What it does |
|---|---|---|---|
| `-port` | `BILLINGUA_PORT` | `8080` | Port to listen on |
| `-host` | `BILLINGUA_HOST` | `0.0.0.0` | `127.0.0.1` = this computer only |
| `-cert`, `-key` | `BILLINGUA_CERT`, `BILLINGUA_KEY` | none | Serve over HTTPS with this certificate |
| `-version` | | | Print the version |

`/healthz` answers `ok` for monitoring.

## For developers

```sh
npm install
npm run dev          # development server
npm test             # tests (see tools/README.md for the official validators)
sh server/build.sh   # builds the server downloads into server/release/ (needs Go 1.24+)
```

The server (`server/`) is a small Go program with the built app embedded, so each download is a single file with no other dependencies.
