# MyBrowser Essentials

个人使用的 Chrome / Edge 扩展。扩展会自动解除打开窗口中的已有分组和新建分组，保留组内的标签页。打开新标签时默认进入 YiHangPavilion，网页暗色跟随系统。点击扩展图标可调整设置。快捷键需要在浏览器的扩展快捷键页面绑定「屏蔽快捷键」命令。

## 安装

把 `dist` 里的整个版本目录（例如 `MyBrowser-Essentials-0.1.1`）复制到准备长期存放的位置。打开 `edge://extensions`，启用开发人员模式，点击「加载解压缩的扩展」，选择刚复制的目录。停用原来的 Auto Close Tab Groups、Custom New Tab、Dark Reader 和 Disable keyboard shortcuts，保留 AdBlock。

## 构建

```sh
npm ci
npm run build
```

每次构建都会在 `dist` 下生成新目录，版本号取自 `extension/manifest.json`。同版本重复构建时，目录名依次追加 `-2`、`-3`。更新已加载的扩展时，将新目录的内容复制到原安装位置，再点「重新加载」即可沿用原有设置。

暗色引擎使用 [Dark Reader](https://github.com/darkreader/darkreader)，MIT 许可随构建产物附带。
