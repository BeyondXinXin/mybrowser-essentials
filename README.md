# MyBrowser Essentials

个人使用的 Chrome / Edge 扩展。点击工具栏图标，左上角的域名按钮可将当前网站加入或移出选中的列表，右上角可开关网页暗色。`Alt+W` 也能切换暗色。

暗色总开关开启时，「反色列表」中的网站直接使用 Dark Reader，「不反色列表」中的网站保留原样。两个列表同时生效，切换标签即可编辑对应列表。两个列表都没命中时，已经是深色的网页保持原样，有可识别的原生深色主题就启用它，其余网页使用 Dark Reader。

列表支持 `*.example.com` 和 `*`。点域名加入列表时，会从另一列表移除同一域名。域名和通配符重叠时优先精确域名，其次取非星号字符更多的规则，同等匹配时优先不反色。

默认新标签页为 YiHangPavilion。扩展自动解除标签组并保留网页。

普通网页默认阻止 Ctrl + 滚轮缩放，可在完整设置中关闭。「屏蔽快捷键 1」默认屏蔽网页的 `Ctrl+S`。如果 Edge 将暗色开关或「屏蔽快捷键 1」显示为「未设置」，扩展会在普通网页上处理对应的默认键。可以在 `edge://extensions/shortcuts` 改绑，已绑定的按键优先。

## 安装

打开 `edge://extensions`，启用开发人员模式，点击「加载解压缩的扩展」，选择 `dist/MyBrowser-Essentials-1.0.0`。如果之前已从别处加载，将此目录的内容覆盖到原安装位置并点「重新加载」，即可保留原有设置。停用原来的 Auto Close Tab Groups、Custom New Tab、Dark Reader 和 Disable keyboard shortcuts，保留 AdBlock。

## 构建

```sh
npm ci
npm run build
```

版本固定为 `1.0.0`，每次构建成功后更新同一个 `dist/MyBrowser-Essentials-1.0.0` 目录。从这里加载扩展后，再次构建只需在扩展管理页点「重新加载」并刷新网页。

暗色使用 Dark Reader 4.9.135 的动态主题及同版本站点适配，MIT 许可随包附带。[站点适配来源](https://github.com/darkreader/darkreader/blob/16315ce11428af9350d8924cea09c4066725709d/src/config/dynamic-theme-fixes.config)
