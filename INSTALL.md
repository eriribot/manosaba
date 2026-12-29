# 魔裁百破 · 服务扩展安装

本地测试版 2.26.3。玩家导入「魔裁百破.png」，在酒馆助手中启用本卡脚本，然后打开聊天。每次进卡都会检查当前酒馆。服务及资源齐全时直接进入舞台，缺项时显示「安装与资源」。不想现在安装可以关闭面板。

- 连接电脑或他人酒馆的手机无需安装服务或再下素材。请让服主在运行 SillyTavern 的主机安装，普通玩家没有写共享目录的权限。
- 只有首次自建或更换服务代码时需要下面的主机操作。已部署前端的酒馆即使没有启用酒馆助手，也能对这张卡检查资源。
- 手机纯资源 ZIP 是 `manosaba-resources-v2.26.3-720.zip`。约 955 MB，资源展开后约 1.10 GB。保留压缩包和安装资源建议预留 2.3 GB。该 ZIP 不包含任何安装器、服务代码或角色卡，**不要手动解压到酒馆目录**。

## 首次准备服务

在「安装与资源」点击「下载服务扩展」。程序从本卡核对并保存，无需登录 GitHub。把 `manosaba-node-v2.26.3.zip` 在运行酒馆的电脑或 Termux 家目录内解压到新的固定目录。仓库成员也可使用已核对版本的独立 Git 克隆。代码目录与资源目录分开。

请先准备已正常启动过的 SillyTavern 1.19.1 或更高版本，使用支持内置 SQLite 的 Node。请核对程序来源，服务插件与酒馆具有相同的系统权限。前一条安装命令只检查，带 `--apply` 的命令会建立 `plugins/manosaba` 链接、首次改动前备份配置、开启 `enableServerPlugins` 并安装当前账号的舞台扩展。开关也会允许加载同一酒馆里的其他服务插件。程序不会关闭或重启任何现有酒馆进程。

### Windows

在解压后的程序目录打开 PowerShell。把第一行换成实际酒馆目录。

```powershell
$st = "D:\SillyTavern"
node install.mjs --host "$st"
node install.mjs --host "$st" --apply
```

### 安卓 Termux

如果酒馆运行在手机的 Termux 内，把程序 ZIP 放在手机的 Download 目录。首次访问共享目录时执行 `termux-setup-storage` 并允许访问。如果已有独立程序目录，请直接进入它，不要再次覆盖解压。

```bash
pkg install -y unzip
mkdir "$HOME/manosaba-node-2.26.3" && cd "$HOME/manosaba-node-2.26.3" && unzip "$HOME/storage/downloads/manosaba-node-v2.26.3.zip"
node install.mjs --host "$HOME/SillyTavern"
node install.mjs --host "$HOME/SillyTavern" --apply
```

多账号酒馆请在两条 node 命令末尾都加 `--profile "已有账号数据目录"`，该目录应含 `settings.json`。已存在不同服务插件或前端版本时会停止，保留旧安装。请先使用独立测试酒馆。完成后保存聊天，自行重启酒馆一次并刷新页面。

## 在卡内安装资源

1. 重新打开角色聊天。管理员会看到目标主机、包名、体积和存放位置。用已有 ZIP 时，推荐保留原名并放入**主机**下载目录。点击「导入下载目录里的包」即可。安卓读取 `~/storage/downloads`，Windows 默认读取当前服务账户的 Downloads。
2. 如果酒馆无法直接读取下载目录，可点「选择资源 ZIP」。确认后，文件将发送给当前酒馆。只有管理自己信任的主机时才使用这个选项。
3. 当服主配置了配套文件的下载地址时，也可以点「下载并安装资源」。传输与校验在主机运行。中断后重试会使用支持 Range 的下载源续传。没有配置下载源时不显示该按钮。版本信息与校验值见程序包中的 `service-assets.json`。
4. 成功后无需再次重启，舞台会自动重连。登录后可用 `/api/plugins/manosaba/setup?check=1` 检查。管理员在程序目录运行 `node install.mjs --verify` 可以逐个核对全部文件。缺少文件时可重装同版 ZIP 补齐。已有自定义文件会被保留，遇到冲突先换一个独立资源目录。

### 主机目录

| 平台 | 持久资源库 |
| --- | --- |
| 安卓 Termux、Linux | `~/.local/share/manosaba/resources/` |
| Windows | `%LOCALAPPDATA%/Manosaba/resources/` |
| 自定义部署 | 由启动酒馆的环境变量 `MANOSABA_MEDIA_HOME` 指定持久目录 |

资源包在库中按版本、清晰度和内容摘要分目录保存。同一台主机同一服务账户的玩家共用媒体，聊天和存档仍由各自账号管理。不能把整个代码库、酒馆数据目录或安卓共享存储当作资源库。服务账户改变时需重新指定持久位置。

可选的 `MANOSABA_DOWNLOAD_DIR` 指定主机上的下载目录，`MANOSABA_MEDIA_URL` 指向由服主管理且有权使用的 HTTPS ZIP 直链。仅限本机测试可使用 HTTP 回环地址。地址由服务端读取，卡片不能传入下载网址或任意系统路径。无需在卡内填写密钥。已存在的自备原作配音可放在程序目录下的 `manosaba-voices`，或使用 `MANOSABA_VOICE_DIR` 指定。
