魔裁百破 · 酒馆扩展与 Node 服务
===================================

服务端提供舞台、审判、聊天存档和资源管理。前端在角色聊天里显示舞台与「安装与资源」面板。单人酒馆在运行 SillyTavern 的设备上安装一次即可。

安装
----

有仓库访问权限时，在固定目录执行以下命令。最后一行换成自己的酒馆根目录。

::

   git clone https://github.com/eriribot/manosaba.git
   cd manosaba
   node install.mjs --host "D:\SillyTavern"

使用程序 ZIP 时，进入解压后的目录执行最后一行。安卓 Termux 通常使用 ``node install.mjs --host "$HOME/SillyTavern"``。

安装器会挂载 Node 服务并把前端装到当前账号。重启一次酒馆，打开角色聊天，按面板提示导入或下载资源。仓库根目录是 Node 插件，酒馆「安装扩展」里的 Git 地址栏只加载前端。详见 `安装说明 <INSTALL.md>`_。

更新时在原克隆目录执行 ``git pull --ff-only``，再运行同一条安装命令，重启酒馆。保留原程序目录，酒馆通过链接使用它。

代码结构
--------

* 根目录的 Node 模块负责挂载、安装和资源传输。``service-assets.json`` 记录配套资源的版本和 SHA-256。
* ``resource/rolecard/tavern-extension/`` 与 ``resource/rolecard/tavern-server/`` 分别存放前端和服务端。新模块放入相应目录即可纳入 Git 和程序 ZIP。
* ``preview/`` 提供舞台脚本、样式、立绘坐标、结局提示与语音运行库。``tools/`` 提供读图、画廊、语音适配与程序打包工具。

构建程序 ZIP
------------

在 Git 工作区运行。第一条读取当前目录的改动，第二条读取指定提交，输出同名文件时会覆盖更新。

::

   python -B tools/package-service.py --out output/node
   python -B tools/package-service.py --ref HEAD --out output/node

打包范围随目录规则更新。回归脚本和构建工具只随源码保存。舞台从外部资源库读取图片、声音、拼音词库和语音索引。更换程序 ZIP 无需重打资源包。

回归测试
--------

::

   node --test preview/verify/tavern-server/service-release.test.mjs preview/verify/tavern-server/media-transfer.test.mjs
   node --experimental-vm-modules preview/verify/tavern-server/media-host-paths.mjs

``preview/verify/tavern-extension/service-card.cjs`` 使用干净的酒馆副本和临时账号。参数依次为酒馆发行目录、酒馆助手目录、角色卡 PNG、对应程序 ZIP 和验收结果目录。测试导入时用 ``MANOSABA_TEST_SERVICE`` 指定解压后的程序目录，``MANOSABA_TEST_MEDIA`` 指定已有资源 ZIP 的绝对路径，``MANOSABA_TEST_MODE`` 可选 ``local``、``download`` 或 ``upload``。
