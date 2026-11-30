# MyBrowser Essentials

个人使用的 Chrome / Edge 扩展。点击工具栏图标即可开关网页暗色、编辑网站列表，或点击「完整设置」。弹窗和设置页的改动立即保存。网站列表支持 `*.example.com` 和 `*`，可以选择只让列表内或列表外的网站变暗。`Alt+Shift+D` 也能切换暗色。默认新标签页为 YiHangPavilion。扩展自动解除标签组并保留网页。

普通网页默认阻止 Ctrl + 滚轮缩放，可在完整设置中关闭。「屏蔽快捷键 1」默认屏蔽网页的 Ctrl+S。Edge 可能将这一栏显示为「未设置」，这时由网页脚本屏蔽。将第一栏绑定到其他按键后，Ctrl+S 恢复网页默认行为。快捷键可在浏览器的扩展快捷键页面改绑。

## 安装

把 `dist` 里的整个版本目录（例如 `MyBrowser-Essentials-0.2.2`）复制到准备长期存放的位置。打开 `edge://extensions`，启用开发人员模式，点击「加载解压缩的扩展」，选择刚复制的目录。停用原来的 Auto Close Tab Groups、Custom New Tab、Dark Reader 和 Disable keyboard shortcuts，保留 AdBlock。

## 构建

```sh
npm ci
npm run build
```

每次构建都会在 `dist` 下生成新目录，版本号取自 `extension/manifest.json`。同版本重复构建时，目录名依次追加 `-2`、`-3`。更新已加载的扩展时，将新目录的内容复制到原安装位置，再点「重新加载」即可沿用原有设置。

暗色使用 Dark Reader 4.9.135 的动态主题及同版本站点适配，MIT 许可随包附带。[站点适配来源](https://github.com/darkreader/darkreader/blob/16315ce11428af9350d8924cea09c4066725709d/src/config/dynamic-theme-fixes.config)
