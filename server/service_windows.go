//go:build windows

package main

import (
	"context"
	"log"
	"os"
	"path/filepath"

	"golang.org/x/sys/windows/svc"
)

// runAsService runs the server under the Windows service manager when Windows started it as a
// service. Started from a console, it returns false and the server runs in the foreground.
func runAsService(cfg config) (bool, error) {
	isService, err := svc.IsWindowsService()
	if err != nil || !isService {
		return false, nil
	}
	// Services have no console: log to %ProgramData%\Billingua\billingua.log (the installer lets the
	// low-privilege Local Service account write there).
	if dir := os.Getenv("ProgramData"); dir != "" {
		_ = os.MkdirAll(filepath.Join(dir, "Billingua"), 0o755)
		if f, err := os.OpenFile(filepath.Join(dir, "Billingua", "billingua.log"), os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644); err == nil {
			log.SetOutput(f)
		}
	}
	return true, svc.Run("Billingua", &service{cfg: cfg})
}

type service struct{ cfg config }

func (s *service) Execute(_ []string, req <-chan svc.ChangeRequest, status chan<- svc.Status) (bool, uint32) {
	status <- svc.Status{State: svc.StartPending}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- serve(ctx, s.cfg) }()
	status <- svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptShutdown}
	for {
		select {
		case err := <-done:
			cancel()
			if err != nil {
				log.Print(err)
				return true, 1
			}
			return false, 0
		case c := <-req:
			switch c.Cmd {
			case svc.Interrogate:
				status <- c.CurrentStatus
			case svc.Stop, svc.Shutdown:
				status <- svc.Status{State: svc.StopPending}
				cancel()
				<-done
				return false, 0
			}
		}
	}
}
