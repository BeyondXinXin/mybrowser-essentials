# MyBrowser Essentials

个人使用的 Chrome / Edge 扩展。打开新标签时默认进入 YiHangPavilion，自动取消新建的标签组，网页暗色跟随系统。点击扩展图标可调整设置。快捷键需要在浏览器的扩展快捷键页面绑定「屏蔽快捷键」命令。

## 安装

打开 `edge://extensions`，启用开发人员模式，将 `dist` 里的 `.crx` 文件拖入页面并确认添加。停用原来的 Auto Close Tab Groups、Custom New Tab、Dark Reader 和 Disable keyboard shortcuts，保留 AdBlock。

## 构建

```sh
npm ci
npm run pack:crx
```

打包使用本机 Windows 版 Edge，输出 `dist/MyBrowser-Essentials-<版本>.crx`，完成后自动清理临时目录。签名密钥保存在 `%LOCALAPPDATA%\MyBrowserEssentials\Signing\extension.pem`，后续打包自动复用。

开发调试时运行 `npm run build`，在扩展管理页选择「加载解压缩的扩展」，指向 `dist/unpacked`。暗色引擎使用 [Dark Reader](https://github.com/darkreader/darkreader)，MIT 许可随构建产物附带。
