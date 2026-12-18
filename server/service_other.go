//go:build !windows

package main

// On Linux and macOS the server is run by systemd (or by hand); there is no service mode to detect.
func runAsService(config) (bool, error) { return false, nil }
