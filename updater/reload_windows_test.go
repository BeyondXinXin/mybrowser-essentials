package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestSetupRequiresLocalConfirmationOfInstalledVersion(t *testing.T) {
	dir := t.TempDir()
	var previousURL string
	for _, reported := range []string{"0.4.0", "0.4.1", "0.4.1"} {
		err := notifyEdge(dir, "test-extension", "0.4.1", func(address string) error {
			t.Helper()
			data, err := os.ReadFile(filepath.Join(dir, "setup-reload.json"))
			if err != nil {
				return err
			}
			var marker struct {
				URL     string
				Expires int64
			}
			if err = json.Unmarshal(data, &marker); err != nil {
				return err
			}
			if marker.URL != address || address == previousURL || marker.Expires <= time.Now().UnixMilli() {
				t.Fatal("expected a fresh, time-limited request")
			}
			previousURL = address
			u, err := url.Parse(address)
			if err != nil {
				return err
			}
			for _, origin := range []string{"https://example.com", "http://" + u.Host} {
				req, err := http.NewRequest("POST", address+"/result?version="+reported, nil)
				if err != nil {
					return err
				}
				req.Header.Set("Origin", origin)
				res, err := http.DefaultClient.Do(req)
				if err != nil {
					return err
				}
				res.Body.Close()
				if origin == "https://example.com" && res.StatusCode != http.StatusNotFound {
					t.Fatal("foreign acknowledgement accepted")
				}
				if origin == "http://"+u.Host && res.StatusCode != http.StatusNoContent {
					t.Fatal("local acknowledgement refused")
				}
			}
			return nil
		})
		if (err == nil) != (reported == "0.4.1") {
			t.Fatalf("reported %s: %v", reported, err)
		}
	}
}
