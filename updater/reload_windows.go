package main

import (
	"context"
	"crypto/rand"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"html/template"
	"net"
	"net/http"
	"path/filepath"
	"time"

	"golang.org/x/sys/windows"
)

//go:embed reload.html
var reloadHTML string
var reloadPage = template.Must(template.New("reload").Parse(reloadHTML))

func openInEdge(url string) error {
	target, err := windows.UTF16PtrFromString("microsoft-edge:" + url)
	if err != nil {
		return err
	}
	return windows.ShellExecute(0, nil, target, nil, nil, windows.SW_SHOWNORMAL)
}

// Open a single loopback tab for this invocation. The tab survives extension
// reload and confirms the version returned by the new worker before closing.
func notifyEdge(dir, id, version string, open func(string) error) error {
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer listener.Close()
	var token [16]byte
	if _, err := rand.Read(token[:]); err != nil {
		return err
	}
	path := "/mybrowser-essentials/reload/" + hex.EncodeToString(token[:])
	origin := "http://" + listener.Addr().String()
	url := origin + path
	data, _ := json.Marshal(struct {
		URL     string `json:"url"`
		Expires int64  `json:"expires"`
	}{url, time.Now().Add(time.Minute).UnixMilli()})
	if err := writeAtomic(filepath.Join(dir, "setup-reload.json"), data); err != nil {
		return err
	}

	done := make(chan bool, 1)
	server := &http.Server{ReadHeaderTimeout: 3 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != listener.Addr().String() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
		switch {
		case r.Method == "GET" && r.URL.Path == path:
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			reloadPage.Execute(w, struct{ ID, Version string }{id, version})
		case r.Method == "POST" && r.URL.Path == path+"/result" && r.Header.Get("Origin") == origin:
			w.WriteHeader(http.StatusNoContent)
			select {
			case done <- r.URL.Query().Get("version") == version:
			default:
			}
		default:
			http.NotFound(w, r)
		}
	})}
	go server.Serve(listener)
	defer func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		defer cancel()
		if err := server.Shutdown(ctx); err != nil {
			server.Close()
		}
	}()
	if err := open(url); err != nil {
		return err
	}
	select {
	case ok := <-done:
		if ok {
			return nil
		}
	case <-time.After(25 * time.Second):
	}
	return errors.New("未收到 Edge 的重载确认。请在已启用本插件的 Edge 配置中打开 edge://extensions，首次从 0.4.0 升级请点一次「重新加载」。")
}
