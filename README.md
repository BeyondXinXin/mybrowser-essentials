# MyBrowser Essentials

个人使用的 Chrome / Edge 扩展。点击工具栏图标，左上角的域名按钮可将当前网站加入或移出选中的列表，右上角可开关网页暗色。`Alt+W` 也能切换暗色。

暗色总开关开启时，「反色列表」中的网站直接使用 Dark Reader，「不反色列表」中的网站保留原样。两个列表同时生效，切换标签即可编辑对应列表。两个列表都没命中时，已经是深色的网页保持原样，有可识别的原生深色主题就启用它，其余网页使用 Dark Reader。

列表支持 `*.example.com` 和 `*`。点域名加入列表时，会从另一列表移除同一域名。域名和通配符重叠时优先精确域名，其次取非星号字符更多的规则，同等匹配时优先不反色。

默认新标签页为 YiHangPavilion。扩展自动解除标签组并保留网页。

普通网页默认阻止 Ctrl + 滚轮缩放，可在完整设置中关闭。「屏蔽快捷键 1」默认屏蔽网页的 `Ctrl+S`。如果 Edge 将暗色开关或「屏蔽快捷键 1」显示为「未设置」，扩展会在普通网页上处理对应的默认键。可以在 `edge://extensions/shortcuts` 改绑，已绑定的按键优先。

## 安装

每台 Windows 电脑首次使用时，下载并运行 [MyBrowser Essentials 安装器](https://codex.beyondxin.com:62897/downloads/MyBrowser-Essentials-Setup.exe)。它会安装服务器上的最新插件，并为当前 Windows 用户注册 Edge 更新器。打开 `edge://extensions`，启用开发人员模式，点击「加载解压缩的扩展」，选择以下固定目录：

```text
%LOCALAPPDATA%\BeyondXinXin\MyBrowser-Essentials\extension
```

以后启动 Edge 或每运行六小时，插件都将按需启动更新器。更新器检查签名，有新版才下载，成功替换后插件自动重载。已经打开的网页可手动刷新。直接再次运行安装器也可以更新。各台电脑安装相同程序，暗色列表等个人设置仍保存在各自的 Edge 配置中。

从旧版迁移时，先记下旧版网站列表和自定义设置。0.4.0 引入固定扩展 ID，Edge 可能会把它识别成另一个扩展。先停用旧版并保留它，方便核对设置。

## 构建

```sh
npm ci
npm run build
```

在 Windows 上使用 Node.js 和 Go 1.26 构建。当前版本为 `0.4.0`。每次发布时同步递增 `package.json`、锁文件和 `extension/manifest.json` 中的版本号。构建会生成固定的 `dist/MyBrowser-Essentials/` 解压目录、`dist/MyBrowser-Essentials-Setup.exe` 和带版本号的插件 ZIP。开发时可以直接加载解压目录；如需自动更新，请加载安装器提供的目录。

## 发布更新

在发布电脑运行 `npm run release`，一次完成构建、签名、上传和公网下载校验。脚本使用已有的 SSH 配置 `~/.ssh/codexport-deploy.conf`。签名使用与扩展公钥对应的本地私钥，默认位于 `%LOCALAPPDATA%\MyBrowserEssentials\Signing\extension.pem`；也可通过 `MBE_SIGNING_KEY` 指定私钥文件路径。

发行文件使用 CodexPort 现有的 HTTPS 静态下载入口，文件名统一以 `MyBrowser-Essentials-` 开头。发布时先放入 ZIP 和安装器，最后切换签名清单。已发布的同版本 ZIP 只允许重复上传相同内容。

暗色使用 Dark Reader 4.9.135 的动态主题及同版本站点适配，MIT 许可随包附带。[站点适配来源](https://github.com/darkreader/darkreader/blob/16315ce11428af9350d8924cea09c4066725709d/src/config/dynamic-theme-fixes.config)
