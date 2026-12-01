package main

import (
	"archive/zip"
	"bytes"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func archiveFiles(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var b bytes.Buffer
	w := zip.NewWriter(&b)
	for name, data := range files {
		f, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := f.Write([]byte(data)); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestSignedUpdateKeepsFixedDirectory(t *testing.T) {
	private, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKIXPublicKey(&private.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	key := base64.StdEncoding.EncodeToString(der)
	dir := t.TempDir()
	var latest release
	var archive []byte
	publish := func(version string, files map[string]string) {
		files["manifest.json"] = fmt.Sprintf(`{"manifest_version":3,"name":"MyBrowser Essentials","key":%q,"version":%q}`, key, version)
		archive = archiveFiles(t, files)
		latest = release{Version: version, SHA256: fmt.Sprintf("%x", sha256.Sum256(archive))}
		hash := sha256.Sum256([]byte(product + "\n" + version + "\n" + latest.SHA256 + "\n"))
		sig, err := rsa.SignPKCS1v15(rand.Reader, private, crypto.SHA256, hash[:])
		if err != nil {
			t.Fatal(err)
		}
		latest.Signature = base64.StdEncoding.EncodeToString(sig)
	}
	var count int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/" + product + "-latest.json":
			json.NewEncoder(w).Encode(latest)
		case "/" + product + "-" + latest.Version + ".zip":
			count++
			w.Write(archive)
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	check := func(want string, fail bool) {
		t.Helper()
		v, err := update(dir, server.URL+"/", key)
		if (err != nil) != fail || (!fail && v != want) {
			t.Fatalf("update returned %q, %v", v, err)
		}
		got, err := installedVersion(filepath.Join(dir, "extension"), key)
		if err != nil || got != want {
			t.Fatalf("installed %q, %v; want %q", got, err, want)
		}
	}
	publish("0.4.0", map[string]string{"obsolete.txt": "old"})
	check("0.4.0", false)
	check("0.4.0", false)
	if count != 1 {
		t.Fatal("same version downloaded twice")
	}
	publish("0.4.1", map[string]string{})
	good := append([]byte(nil), archive...)
	archive[0] ^= 1
	check("0.4.0", true)
	archive = good
	signature := latest.Signature
	latest.Signature = "invalid"
	check("0.4.0", true)
	latest.Signature = signature
	check("0.4.1", false)
	if _, err := os.Stat(filepath.Join(dir, "extension", "obsolete.txt")); !os.IsNotExist(err) {
		t.Fatal("stale installed file")
	}
	publish("0.4.0", map[string]string{})
	if err := os.Rename(filepath.Join(dir, "extension"), filepath.Join(dir, "extension.previous")); err != nil {
		t.Fatal(err)
	}
	check("0.4.1", false)
	publish("0.4.2", map[string]string{"../outside": "bad"})
	check("0.4.1", true)
}
