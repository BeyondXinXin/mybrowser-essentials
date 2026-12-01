package main

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows"
)

const executable = product + "-Setup.exe"

func extensionOrigin() (string, error) {
	der, err := base64.StdEncoding.DecodeString(publicKey)
	if err != nil || len(der) == 0 {
		return "", errors.New("缺少插件公钥")
	}
	sum := sha256.Sum256(der)
	var id strings.Builder
	for _, b := range sum[:16] {
		id.WriteByte('a' + b>>4)
		id.WriteByte('a' + b&15)
	}
	return "chrome-extension://" + id.String() + "/", nil
}

func writeAtomic(path string, data []byte) error {
	old, err := os.ReadFile(path)
	if err == nil && bytes.Equal(old, data) {
		return nil
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".install-")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, writeErr := tmp.Write(data)
	if err := errors.Join(writeErr, tmp.Close()); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

func installUpdater(dir string) error {
	self, err := os.Executable()
	if err != nil {
		return err
	}
	target := filepath.Join(dir, executable)
	if strings.EqualFold(self, target) {
		return nil
	}
	data, err := os.ReadFile(self)
	if err != nil {
		return err
	}
	return writeAtomic(target, data)
}

func runSetup(dir, origin string) error {
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	file, err := os.OpenFile(filepath.Join(dir, ".update.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer file.Close()
	var overlapped windows.Overlapped
	handle := windows.Handle(file.Fd())
	if err := windows.LockFileEx(handle, windows.LOCKFILE_EXCLUSIVE_LOCK, 0, 1, 0, &overlapped); err != nil {
		return err
	}
	defer windows.UnlockFileEx(handle, 0, 1, 0, &overlapped)
	extensionDir := filepath.Join(dir, "extension")
	_, existing := os.Stat(filepath.Join(extensionDir, "manifest.json"))
	if existing != nil && !errors.Is(existing, os.ErrNotExist) {
		return existing
	}
	version, err := update(dir, downloads, publicKey)
	if err != nil {
		return err
	}
	if err := installUpdater(dir); err != nil {
		return err
	}
	fmt.Printf("插件 %s 已就绪。\n", version)
	if errors.Is(existing, os.ErrNotExist) {
		fmt.Printf("首次使用请在 edge://extensions 加载此目录：\n%s\n", extensionDir)
		return nil
	}
	id := strings.TrimSuffix(strings.TrimPrefix(origin, "chrome-extension://"), "/")
	if err := notifyEdge(extensionDir, id, version, openInEdge); err != nil {
		return err
	}
	fmt.Println("Edge 已重新加载插件。")
	return nil
}

func nativeMessage(in io.Reader, out io.Writer, action func() (string, error)) error {
	var n uint32
	if err := binary.Read(in, binary.LittleEndian, &n); err != nil {
		return err
	}
	if n == 0 || n > 4096 {
		return errors.New("无效的消息长度")
	}
	data := make([]byte, n)
	if _, err := io.ReadFull(in, data); err != nil {
		return err
	}
	var request struct{ Action string }
	var version string
	err := json.Unmarshal(data, &request)
	if err == nil {
		if request.Action == "update" {
			version, err = action()
		} else {
			err = errors.New("未知操作")
		}
	}
	result := map[string]any{"ok": err == nil}
	if err != nil {
		result["error"] = err.Error()
	} else {
		result["version"] = version
	}
	data, err = json.Marshal(result)
	if err != nil {
		return err
	}
	if err := binary.Write(out, binary.LittleEndian, uint32(len(data))); err != nil {
		return err
	}
	_, err = out.Write(data)
	return err
}

func run(args []string) error {
	origin, err := extensionOrigin()
	if err != nil {
		return err
	}
	local := os.Getenv("LOCALAPPDATA")
	if !filepath.IsAbs(local) {
		return errors.New("无法定位用户的本地应用目录")
	}
	dir := filepath.Join(local, "BeyondXinXin", product)
	if len(args) > 0 && args[0] == origin {
		// An already-running 0.4.0 profile can still discover a manually
		// installed upgrade. This compatibility path never contacts the server.
		return nativeMessage(os.Stdin, os.Stdout, func() (string, error) { return installedVersion(filepath.Join(dir, "extension"), publicKey) })
	}
	if len(args) != 0 && !(len(args) == 1 && args[0] == "--install") {
		return errors.New("无效的调用来源或参数")
	}
	fmt.Printf("MyBrowser Essentials 安装器 %s，正在检查服务器上的最新插件…\n", setupVersion)
	return runSetup(dir, origin)
}

func main() {
	err := run(os.Args[1:])
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
	}
	if len(os.Args) == 1 {
		fmt.Print("按回车关闭。")
		bufio.NewReader(os.Stdin).ReadString('\n')
	}
	if err != nil {
		os.Exit(1)
	}
}
