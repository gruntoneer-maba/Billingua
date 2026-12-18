// Billingua server: serves the Billingua web app from a single file, so it can run on a PC or a
// small Linux box and be opened from any browser on the network. The app itself still keeps every
// invoice in the browser that uses it: this server only hands out the app's files and stores nothing.
package main

import (
	"bytes"
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path"
	"strconv"
	"strings"
	"syscall"
	"time"
)

//go:embed all:web
var webFS embed.FS

var version = "dev"

type config struct {
	host, cert, key string
	port            int
}

func main() {
	cfg := config{}
	flag.StringVar(&cfg.host, "host", envOr("BILLINGUA_HOST", "0.0.0.0"), "address to listen on (127.0.0.1 = this computer only)")
	flag.IntVar(&cfg.port, "port", envInt("BILLINGUA_PORT", 8080), "port to listen on")
	flag.StringVar(&cfg.cert, "cert", os.Getenv("BILLINGUA_CERT"), "TLS certificate file (optional, enables HTTPS)")
	flag.StringVar(&cfg.key, "key", os.Getenv("BILLINGUA_KEY"), "TLS private key file (optional, enables HTTPS)")
	showVersion := flag.Bool("version", false, "print the version and exit")
	flag.Parse()
	if *showVersion {
		fmt.Println("billingua-server", version)
		return
	}
	if (cfg.cert == "") != (cfg.key == "") {
		log.Fatal("give both -cert and -key, or neither")
	}

	if handled, err := runAsService(cfg); handled {
		if err != nil {
			log.Fatal(err)
		}
		return
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := serve(ctx, cfg); err != nil {
		log.Fatal(err)
	}
}

// serve runs the web server until ctx is cancelled.
func serve(ctx context.Context, cfg config) error {
	site, err := fs.Sub(webFS, "web")
	if err != nil {
		return err
	}
	if _, err := fs.Stat(site, "index.html"); err != nil {
		return errors.New("this build has no app files inside (web/index.html missing)")
	}
	addr := net.JoinHostPort(cfg.host, strconv.Itoa(cfg.port))
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		return fmt.Errorf("cannot listen on %s: %w (is another program using port %d? start with -port to pick another)", addr, err, cfg.port)
	}
	srv := &http.Server{
		Handler:           handler(site),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	scheme := "http"
	if cfg.cert != "" {
		scheme = "https"
	}
	log.Printf("Billingua %s is running.", version)
	for _, u := range urls(scheme, cfg.host, cfg.port) {
		log.Printf("  Open %s", u)
	}
	errc := make(chan error, 1)
	go func() {
		if cfg.cert != "" {
			errc <- srv.ServeTLS(ln, cfg.cert, cfg.key)
		} else {
			errc <- srv.Serve(ln)
		}
	}()
	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
		log.Print("Stopping Billingua.")
		sctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return srv.Shutdown(sctx)
	}
}

var mimeTypes = map[string]string{
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
	".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff",
	".ttf": "font/ttf", ".otf": "font/otf", ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8",
	".map": "application/json", ".pdf": "application/pdf", ".xml": "application/xml",
}

func handler(site fs.FS) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("X-Frame-Options", "SAMEORIGIN")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			h.Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if r.URL.Path == "/healthz" {
			h.Set("Cache-Control", "no-store")
			fmt.Fprintln(w, "ok")
			return
		}
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if name == "" {
			name = "index.html"
		}
		data, err := fs.ReadFile(site, name)
		if err != nil {
			// Unknown paths without an extension are app routes: hand out the app.
			if path.Ext(name) == "" {
				name = "index.html"
				data, err = fs.ReadFile(site, name)
			}
			if err != nil {
				http.NotFound(w, r)
				return
			}
		}
		if ct, ok := mimeTypes[strings.ToLower(path.Ext(name))]; ok {
			h.Set("Content-Type", ct)
		}
		switch {
		case strings.HasPrefix(name, "assets/"):
			h.Set("Cache-Control", "public, max-age=31536000, immutable") // file names carry a content hash
		default:
			h.Set("Cache-Control", "no-cache") // index.html, sw.js, manifest: always check for updates
		}
		http.ServeContent(w, r, name, startTime, bytes.NewReader(data))
	})
}

var startTime = time.Now()

// urls lists the addresses people can type in a browser.
func urls(scheme, host string, port int) []string {
	p := strconv.Itoa(port)
	if host != "0.0.0.0" && host != "::" && host != "" {
		return []string{scheme + "://" + net.JoinHostPort(host, p)}
	}
	out := []string{scheme + "://localhost:" + p + "  (on this computer)"}
	ifaces, _ := net.Interfaces()
	for _, ifc := range ifaces {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := ifc.Addrs()
		for _, a := range addrs {
			ipn, ok := a.(*net.IPNet)
			if !ok || ipn.IP.To4() == nil || ipn.IP.IsLinkLocalUnicast() {
				continue
			}
			out = append(out, scheme+"://"+net.JoinHostPort(ipn.IP.String(), p)+"  (from other devices on your network)")
		}
	}
	return out
}

func envOr(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

func envInt(k string, d int) int {
	if v, err := strconv.Atoi(os.Getenv(k)); err == nil {
		return v
	}
	return d
}
