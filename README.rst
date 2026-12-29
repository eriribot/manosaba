魔裁百破 · 酒馆插件扩展
=======================

「魔裁百破」角色卡的 SillyTavern 服务端插件与舞台前端扩展。包含 Node 服务、浏览器舞台扩展、卡内「安装与资源」面板和资源打包工具。

详细步骤见 `安装说明 INSTALL.md <INSTALL.md>`_。

目录说明
--------

* ``index.mjs``：SillyTavern 服务端插件入口，挂载舞台与资源管理接口（``/api/plugins/manosaba/``）。
* ``install.mjs``：一键安装脚本，挂载服务插件、开启 ``enableServerPlugins`` 并安装当前账号的前端扩展。
* ``service-media.mjs``、``service-transfer.mjs``：资源包的导入、下载（支持 HTTP/HTTPS、跳转和 Range 续传）与解压安装。
* ``resource/rolecard/tavern-server``：楼层编译、SQLite 存档、审判与演出接口。
* ``resource/rolecard/tavern-extension``：浏览器端舞台扩展源码，安装时复制到账号扩展目录。
* ``resource/rolecard/service-panel.mjs`` 与 ``service-download.js``：卡内「安装与资源」面板和程序 ZIP 下载按钮。
* ``tools/package-service.py``：打包服务端程序 ZIP，直接输出 ``manosaba-node-v<版本>.zip``。

安装
----

在运行 SillyTavern 的电脑或 Termux 上准备 Node 25+（或支持内置 ``node:sqlite`` 的版本），解压程序 ZIP 后执行：

::

   node install.mjs --host <SillyTavern目录>

脚本会启用服务插件并安装前端扩展。重启酒馆后导入角色卡，进入聊天按面板提示安装资源 ZIP 即可。

常用环境变量：

* ``MANOSABA_MEDIA_HOME``：资源库位置（默认在 ``~/.local/share/manosaba/resources`` 或 Windows ``%LOCALAPPDATA%/Manosaba/resources``）。
* ``MANOSABA_DOWNLOAD_DIR``：从主机本地导入时查找 ZIP 的下载目录。
* ``MANOSABA_MEDIA_URL``：面板「下载并安装资源」按钮使用的资源包 URL（支持任意 HTTP/HTTPS 地址）。

打包与开发
----------

直接从当前工作目录打包程序 ZIP（重复执行会覆盖更新）：

::

   python tools/package-service.py --out output/node

如需打包某个 Git 提交：``python tools/package-service.py --ref <commit> --out output/node``。

构建纯资源 ZIP 的流程：先用 ``tools/build_mobile_720.py`` 生成中间数据，再用 ``tools/resource-archive.py`` 生成纯数据 ZIP，把输出的摘要写入 ``service-assets.json`` 后重新打包程序和角色卡。

测试
----

::

   node --test preview/verify/tavern-server/service-release.test.mjs preview/verify/tavern-server/media-transfer.test.mjs
   node --experimental-vm-modules preview/verify/tavern-server/media-host-paths.mjs

浏览器端完整流程脚本 ``preview/verify/tavern-extension/service-card.cjs`` 需要一个干净的酒馆发行目录、酒馆助手目录、角色卡 PNG 和程序 ZIP 作为参数。
