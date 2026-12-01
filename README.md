# MyBrowser Essentials

个人使用的 Chrome / Edge 扩展。点击工具栏图标，左上角的域名按钮可将当前网站加入或移出选中的列表，右上角可开关网页暗色。`Alt+W` 也能切换暗色。

「仅列表内变暗」和「列表内不变暗」各自保存域名，选中哪个就使用哪个。支持 `*.example.com` 和 `*`，改动立即生效。已经是深色的网页保持原样，能识别网站原生深色主题时优先使用它，其余网页使用 Dark Reader。

默认新标签页为 YiHangPavilion。扩展自动解除标签组并保留网页。

普通网页默认阻止 Ctrl + 滚轮缩放，可在完整设置中关闭。「屏蔽快捷键 1」默认屏蔽网页的 `Ctrl+S`。如果 Edge 将暗色开关或「屏蔽快捷键 1」显示为「未设置」，扩展会在普通网页上处理对应的默认键。可以在 `edge://extensions/shortcuts` 改绑，已绑定的按键优先。

## 安装

把 `dist` 里的整个版本目录（例如 `MyBrowser-Essentials-0.3.1`）复制到准备长期存放的位置。打开 `edge://extensions`，启用开发人员模式，点击「加载解压缩的扩展」，选择刚复制的目录。停用原来的 Auto Close Tab Groups、Custom New Tab、Dark Reader 和 Disable keyboard shortcuts，保留 AdBlock。

## 构建

```sh
npm ci
npm run build
```

每次构建都会在 `dist` 下生成新目录，版本号取自 `extension/manifest.json`。同版本重复构建时，目录名依次追加 `-2`、`-3`。更新已加载的扩展时，将新目录的内容复制到原安装位置，再点「重新加载」即可沿用原有设置。

暗色使用 Dark Reader 4.9.135 的动态主题及同版本站点适配，MIT 许可随包附带。[站点适配来源](https://github.com/darkreader/darkreader/blob/16315ce11428af9350d8924cea09c4066725709d/src/config/dynamic-theme-fixes.config)
