魔裁百破 · 酒馆服务组件
=======================

这是非官方、使用 AI 的本地测试项目。此仓库只管理代码和安装校验信息。游戏图片、音视频、剧本文件、角色卡成品、用户数据和密钥不在仓库中。没有公开资源下载地址。

先读 `安装与自检 <INSTALL.md>`_。代码仓库和卡内的程序 ZIP 是安装程序的两种来源，选一种即可。程序目录保留在运行酒馆的电脑或 Termux 家目录内。

目录说明
--------

* ``index.mjs`` 是独立的 SillyTavern 服务入口。缺少素材时在登录后的 ``/api/plugins/manosaba/setup`` 报告缺项，游戏接口不会假装就绪。
* ``install.mjs`` 负责首次挂载。只有服主显式使用 ``--apply`` 才会安装，不终止酒馆或其他进程。
* ``service-media.mjs`` 与 ``service-transfer.mjs`` 在主机独立目录检查、下载、导入和核对资源。管理接口只接受锁定的资源版本，不接受浏览器指定的下载 URL、路径或命令。
* ``resource/rolecard/tavern-server`` 提供楼层编译、SQLite、审判与演出接口。``resource/rolecard/tavern-extension`` 是浏览器端扩展的源码，安装时生成完整文件集。
* ``resource/rolecard/service-download.js`` 是酒馆助手的卡内按钮。下载由用户点击触发。脚本不请求 GitHub 令牌，不执行系统命令。
* ``tools/package-service.py`` 从受审查的 Git 树生成程序 ZIP。``resource/rolecard/build-service-card.mjs`` 需要另备本地卡片源和匹配的 PNG 解析器。图片、音视频和原始剧本不会随代码同步。

提交之前
--------

默认不跟踪新文件。确认路径和内容后，在 ``.gitignore`` 添加单个文件的精确例外，再运行以下命令。

::

   git diff --cached --stat
   python -B tools/check-git-code.py
   node --test preview/verify/tavern-server/service-release.test.mjs preview/verify/tavern-server/media-transfer.test.mjs
   node --experimental-vm-modules preview/verify/tavern-server/media-host-paths.mjs

检查脚本只读取暂存树，拒绝额外文件、链接、二进制数据、超大文本和常见敏感内容。人工审查仍需确认新文件的内容及来源。不要强制添加被排除的文件。

本地程序包
----------

已提交的源码可按下列命令生成程序 ZIP。检查时使用新目录。

::

   python -B tools/package-service.py --ref HEAD --out output/node

生成素材包还需要开发者本机已有的原包、索引和打包依赖。程序包不包含这些素材，也不授予任何素材再发布许可。

资源与程序分开
--------------

先用 ``tools/build_mobile_720.py`` 在 tmp 生成中间数据，再用 ``tools/resource-archive.py`` 转为纯数据 ZIP。核对输出的资源清单后同步代码中的 ``service-assets.json``，再构建程序和角色卡。不要用中间数据代替纯资源包。

通过 ``tools/build_mobile_player.py --bundle 程序ZIP --card-dir 角色卡构建目录 --resources 纯资源ZIP`` 核对媒体、程序和两组 PNG 元数据。此步骤只将核对通过的 PNG 放到纯资源包旁。不要把用户配置、素材或成品添加到 Git。

验收
----

* 路径测试模拟安卓、Linux 和 Windows。可在命令末尾传入已解压的程序根目录。安卓系统的存储权限、剩余空间和后台运行仍需在真机检查。
* ``python -B preview/verify/tools/audit_mobile_media.py 精简版ZIP 纯资源ZIP`` 从成品重新拼出共享图块的表情，逐张比对摘要，核对音乐、音效及视频内音轨。使用 Python 3.11 及以上，并安装 imageio-ffmpeg。
* ``preview/verify/tavern-extension/service-card.cjs`` 使用干净酒馆副本和临时账号。参数依次为酒馆发行目录、酒馆助手目录、角色卡 PNG、程序 ZIP、验收结果目录。需要 playwright-core、无头浏览器及配套的酒馆依赖。默认只检查卡内下载。
* 测资源时，使用 ``MANOSABA_TEST_SERVICE`` 指定解压后的程序目录，``MANOSABA_TEST_MEDIA`` 指定原名纯资源 ZIP 的绝对路径。分别将 ``MANOSABA_TEST_MODE`` 设为 ``local``、``upload`` 或 ``download`` 后执行脚本。三条路径均验证新会话复用资源。第一条还会在临时目录模拟缺件并重新导入。第三条用回环服务器验证重定向和断点续传，不依赖外部下载站。
