# 魔裁百破 · 安装服务扩展

适用于 2.26.3 本地测试版。已有可用的魔裁酒馆时，直接进入角色聊天即可。只在**运行 SillyTavern 的设备**安装一次。使用别人酒馆的手机或平板无需安装 Node。

## 准备文件

1. 准备 SillyTavern 1.19.1 或更高版本，先完成它本身的安装。Node 需要支持内置 SQLite。在终端运行 `node -e "console.log(!!require('node:sqlite').DatabaseSync)"`，应看到 `true`。
2. 在酒馆助手中启用本卡脚本，点「下载服务扩展」。这个按钮从本卡保存 `manosaba-node-v2.26.3.zip`，不需要 GitHub 登录。如果没有酒馆助手，可以直接使用单独的程序 ZIP。拿到代码仓库的服主也可以使用已核对版本的独立克隆。
3. 将程序解压到新的固定目录。不要直接覆盖已有酒馆、已有插件或开发目录。另备 **一个** 同版资源包，保持 ZIP 形式。
   - 手机优先选 `manosaba-data-v2.26.3-720.zip`。两支片头为 720p，部分图片使用有损压缩，音乐和音效保留。
   - 也可以选 `manosaba-mobile-v2.26.3-compact.zip`。安装器只读取其中的资源部分。
4. 确认程序来源可信。Node 插件在酒馆进程中运行。安装会在酒馆的 `plugins/manosaba` 建立链接，备份并启用 `config.yaml` 的 `enableServerPlugins`，为指定账号安装舞台前端。启用该设置也会加载该酒馆里其他已安装的服务插件。不会自动停止、重启酒馆或覆盖已有角色卡。自备语音包可放到程序目录下的 `manosaba-voices`。

## Windows

在**解压后的程序目录**打开 PowerShell。按自己实际的目录改前两行。第一条 node 命令只检查，确认目标位置正确后执行下一条。

```powershell
$st = 'D:\SillyTavern'
$assets = Join-Path $HOME 'Downloads\manosaba-data-v2.26.3-720.zip'
node install.mjs --host "$st" --assets "$assets"
node install.mjs --host "$st" --assets "$assets" --apply
```

## 安卓 Termux

先准备好 Termux 和酒馆，把程序 ZIP 和资源 ZIP 都放在手机下载目录。首次访问需在 Termux 运行 `termux-setup-storage` 并允许访问。安装过程序时请回到原程序目录，不要重复解压。下面示例假设酒馆在家目录的 SillyTavern 文件夹。

```bash
pkg install -y unzip
mkdir "$HOME/manosaba-node-2.26.3" && cd "$HOME/manosaba-node-2.26.3" && unzip "$HOME/storage/downloads/manosaba-node-v2.26.3.zip"
node install.mjs --host "$HOME/SillyTavern" --assets "$HOME/storage/downloads/manosaba-data-v2.26.3-720.zip"
```

确认目标正确，在同一目录执行安装。程序请留在 Termux 家目录，安卓共享下载目录可能不支持安装所需的文件链接。

```bash
node install.mjs --host "$HOME/SillyTavern" --assets "$HOME/storage/downloads/manosaba-data-v2.26.3-720.zip" --apply
```

## 进卡前核对

- 多账号酒馆在检查和安装两条命令后都加上 `--profile "已有账号目录"`，该目录中应有 `settings.json`。已存在其他安装时，请勿删除旧目录，请在独立测试实例中核对。
- 在程序目录执行 `node install.mjs --verify`。每个资源都会重新核对。中断时可在原目录重复执行同一条安装命令。遇到本地改动会停下并标明位置。
- 保存当前聊天，按平常的方式重启酒馆，刷新并登录。在酒馆地址后打开 `/api/plugins/manosaba/setup`。看到 `ready` 为 `true` 后打开「魔裁百破」。如果下载按钮来自原始卡，继续使用已导入的卡，避免重复导入。
- 若提示 `needs_media`、`invalid_media` 或 `incomplete_media`，请先核对程序位置和配套 ZIP，再用上面的命令检查。服务端没有远程安装接口。不要将令牌、聊天和本机配置写入卡片或反馈截图。
