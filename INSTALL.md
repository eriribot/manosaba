# 魔裁百破 · 安装说明

导入「魔裁百破.png」，在酒馆助手中启用本卡脚本，然后打开聊天。扩展会自动检查酒馆里的服务和资源。都已就绪就直接进入舞台，缺项时会打开「安装与资源」面板。

连接别人酒馆的手机不需要在手机上安装服务或下载素材，服主在自己的主机上装一次即可，所有连接这台主机的玩家共用资源。

- 配套资源包是 `manosaba-resources-v2.26.3-720.zip`（约 955 MB，展开约 1.10 GB），不需要手动解压，面板会自动导入。
- 安装资源时，保留压缩包并留出约 2.3 GB 空间最稳妥。

## 1. 安装服务扩展

在「安装与资源」面板点「下载服务扩展」，将 `manosaba-node-v2.26.3.zip` 解压到运行酒馆的电脑或 Termux 家目录下的固定位置。有仓库访问权限也可以用 `git clone https://github.com/eriribot/manosaba.git` 获取程序。两种方式任选一种，进入解压或克隆后的程序目录再运行安装命令。

需要 SillyTavern 1.19.1 或更高版本，以及能直接加载 `node:sqlite` 的 Node。执行一次对应平台的安装命令即可。加 `--dry-run` 可以只检查不写入。

### Windows

在程序目录打开 PowerShell，把第一行的路径换成你的酒馆目录。

```powershell
$st = "D:\SillyTavern"
node install.mjs --host "$st"
```

### 安卓 Termux

通过 Git 克隆的用户直接在仓库目录执行最后一行。用 ZIP 安装且首次读取手机 Download 时，先执行 `termux-setup-storage` 允许访问。

```bash
pkg install -y unzip
mkdir -p "$HOME/manosaba-node-2.26.3" && cd "$HOME/manosaba-node-2.26.3"
unzip -o "$HOME/storage/downloads/manosaba-node-v2.26.3.zip"
node install.mjs --host "$HOME/SillyTavern"
```

如果酒馆是多账号模式，或想指定特定账号数据目录，加 `--profile "/path/to/SillyTavern/data/default-user"`（目录里应有 `settings.json`）。

脚本会挂载 `plugins/manosaba`、在 `config.yaml` 开启 `enableServerPlugins`（首次改动前自动备份 `.manosaba.bak`）并把舞台前端扩展装到对应账号的 `extensions/manosaba-stage`。旧文件改动前会备份到 `manosaba-backups`。安装完成后重启一次酒馆并刷新页面。

## 2. 在卡内安装资源

重启后重新打开角色聊天，从以下方式中选一种即可。

1. 把 `manosaba-resources-v2.26.3-720.zip` 放进主机下载目录（Termux 是 `~/storage/downloads`，Windows 是当前用户的 Downloads），点「导入下载目录里的包」。
2. 点「选择资源 ZIP」，在弹窗确认后从浏览器传给酒馆并自动安装。
3. 服主在酒馆环境变量配置 `MANOSABA_MEDIA_URL` 后，面板会出现「下载并安装资源」。支持 HTTP/HTTPS 直链和跳转。中断后重试会用 Range 断点续传。

安装过程中关闭面板不会中断后台任务，再打开可以看到进度和报错原因。成功后舞台自动重连，不需要再重启酒馆。

- 登录后可用 `/api/plugins/manosaba/setup?check=1` 查看状态。
- 在程序目录运行 `node install.mjs --verify` 可以逐个核对全部资源文件的 SHA-256。
- 缺文件或文件损坏时，重新执行一次导入会自动补齐或覆盖有问题的文件，已完好的文件不会动。

### 资源存放目录

| 平台 | 默认资源库位置 |
| --- | --- |
| 安卓 Termux、Linux | `~/.local/share/manosaba/resources/` |
| Windows | `%LOCALAPPDATA%/Manosaba/resources/` |

可选的环境变量由启动酒馆的账号设置。

- `MANOSABA_MEDIA_HOME` 指定资源库目录。
- `MANOSABA_DOWNLOAD_DIR` 指定「导入下载目录里的包」使用的目录。
- `MANOSABA_MEDIA_URL` 指定默认资源包下载地址，支持 HTTP 和 HTTPS。
- `MANOSABA_VOICE_DIR` 指定自备语音目录。也可以把语音放在程序目录下的 `manosaba-voices`。
