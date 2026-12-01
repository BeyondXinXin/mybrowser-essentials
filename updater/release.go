package main

import (
	"archive/zip"
	"bytes"
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const product = "MyBrowser-Essentials"
const downloads = "https://codex.beyondxin.com:62897/downloads/"
const maxPackage = 16 << 20

var publicKey string // DER-encoded RSA public key, supplied by build.mjs.
var setupVersion string
var versionPattern = regexp.MustCompile(`^(0|[1-9][0-9]{0,4})(\.(0|[1-9][0-9]{0,4})){2}$`)
var httpClient = &http.Client{Timeout: 45 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error {
	return http.ErrUseLastResponse
}}

type release struct {
	Version   string `json:"version"`
	SHA256    string `json:"sha256"`
	Signature string `json:"signature"`
}

func versionNumber(s string) (uint64, error) {
	if !versionPattern.MatchString(s) {
		return 0, fmt.Errorf("无效版本 %q", s)
	}
	var value uint64
	for _, part := range strings.Split(s, ".") {
		n, err := strconv.ParseUint(part, 10, 16)
		if err != nil {
			return 0, err
		}
		value = value<<16 | n
	}
	return value, nil
}

func (r release) verify(key string) error {
	if _, err := versionNumber(r.Version); err != nil {
		return err
	}
	sum, err := hex.DecodeString(r.SHA256)
	if err != nil || len(sum) != sha256.Size {
		return errors.New("无效的软件包摘要")
	}
	der, err := base64.StdEncoding.DecodeString(key)
	if err != nil {
		return err
	}
	parsed, err := x509.ParsePKIXPublicKey(der)
	if err != nil {
		return err
	}
	pub, ok := parsed.(*rsa.PublicKey)
	if !ok {
		return errors.New("无效的发行公钥")
	}
	sig, err := base64.StdEncoding.DecodeString(r.Signature)
	if err != nil {
		return err
	}
	digest := sha256.Sum256([]byte(product + "\n" + r.Version + "\n" + r.SHA256 + "\n"))
	return rsa.VerifyPKCS1v15(pub, crypto.SHA256, digest[:], sig)
}

func download(url string, limit int64) ([]byte, error) {
	resp, err := httpClient.Get(url)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("下载失败：HTTP %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if int64(len(data)) > limit {
		return nil, errors.New("下载文件超过限制")
	}
	return data, err
}

func installedVersion(dir, key string) (string, error) {
	data, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return "", err
	}
	var m struct {
		Name, Key, Version string
		Format             int `json:"manifest_version"`
	}
	if err := json.Unmarshal(data, &m); err != nil {
		return "", err
	}
	if m.Name != "MyBrowser Essentials" || m.Format != 3 || m.Key != key {
		return "", errors.New("目录中的扩展与更新器不匹配")
	}
	_, err = versionNumber(m.Version)
	return m.Version, err
}

func unpack(data []byte, dir string) error {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return err
	}
	if len(z.File) > 1000 {
		return errors.New("软件包文件过多")
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer root.Close()
	const limit = 64 << 20
	remaining := int64(limit)
	for _, f := range z.File {
		name, err := filepath.Localize(strings.TrimSuffix(f.Name, "/"))
		if err != nil || name == "." || strings.ContainsAny(f.Name, "\\:") {
			return fmt.Errorf("无效的软件包路径 %q", f.Name)
		}
		if f.FileInfo().IsDir() {
			if err := root.MkdirAll(name, 0755); err != nil {
				return err
			}
			continue
		}
		if !f.Mode().IsRegular() || f.UncompressedSize64 > uint64(remaining) {
			return errors.New("软件包条目异常")
		}
		if err := root.MkdirAll(filepath.Dir(name), 0755); err != nil {
			return err
		}
		in, err := f.Open()
		if err != nil {
			return err
		}
		out, err := root.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
		if err != nil {
			in.Close()
			return err
		}
		n, copyErr := io.Copy(out, io.LimitReader(in, int64(f.UncompressedSize64)+1))
		closeErr := out.Close()
		in.Close()
		if err := errors.Join(copyErr, closeErr); err != nil {
			return err
		}
		if n != int64(f.UncompressedSize64) {
			return errors.New("解压大小不匹配")
		}
		remaining -= n
	}
	return nil
}

// Called under the per-installation file lock. A process killed between the two
// renames leaves the old installation in previous until the next invocation.
func update(dir, base, key string) (string, error) {
	target := filepath.Join(dir, "extension")
	previous := filepath.Join(dir, "extension.previous")
	exists := func(path string) (bool, error) {
		info, err := os.Lstat(path)
		if errors.Is(err, os.ErrNotExist) {
			return false, nil
		}
		if err != nil {
			return false, err
		}
		if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return false, fmt.Errorf("安装路径异常：%s", path)
		}
		return true, nil
	}
	haveTarget, err := exists(target)
	if err != nil {
		return "", err
	}
	havePrevious, err := exists(previous)
	if err != nil {
		return "", err
	}
	if havePrevious && !haveTarget {
		if err := os.Rename(previous, target); err != nil {
			return "", err
		}
		haveTarget, havePrevious = true, false
	}
	var current string
	if haveTarget {
		current, err = installedVersion(target, key)
		if err != nil {
			return "", err
		}
	}
	if havePrevious {
		if _, err := installedVersion(previous, key); err != nil {
			return "", err
		}
		if err := os.RemoveAll(previous); err != nil {
			return "", err
		}
	}
	data, err := download(base+product+"-latest.json", 8192)
	if err != nil {
		return "", err
	}
	var latest release
	if err := json.Unmarshal(data, &latest); err != nil {
		return "", err
	}
	if err := latest.verify(key); err != nil {
		return "", fmt.Errorf("更新清单签名校验失败：%w", err)
	}
	if haveTarget {
		a, _ := versionNumber(current)
		b, _ := versionNumber(latest.Version)
		if a >= b {
			return current, nil
		}
	}
	data, err = download(base+product+"-"+latest.Version+".zip", maxPackage)
	if err != nil {
		return "", err
	}
	if fmt.Sprintf("%x", sha256.Sum256(data)) != latest.SHA256 {
		return "", errors.New("软件包 SHA-256 不匹配")
	}
	stage, err := os.MkdirTemp(dir, ".unpack-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(stage)
	if err := unpack(data, stage); err != nil {
		return "", err
	}
	version, err := installedVersion(stage, key)
	if err != nil {
		return "", err
	}
	if version != latest.Version {
		return "", errors.New("软件包版本与更新清单不一致")
	}
	if haveTarget {
		if err := os.Rename(target, previous); err != nil {
			return "", err
		}
	}
	if err := os.Rename(stage, target); err != nil {
		if haveTarget {
			return "", errors.Join(err, os.Rename(previous, target))
		}
		return "", err
	}
	if haveTarget {
		if err := os.RemoveAll(previous); err != nil {
			return "", err
		}
	}
	return latest.Version, nil
}
