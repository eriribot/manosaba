魔裁百破 · 酒馆服务组件
=======================

这是非官方、使用 AI 的本地测试项目。此仓库只管理代码和安装校验信息。游戏图片、音视频、剧本文件、角色卡成品、用户数据和密钥不在仓库中。没有公开资源下载地址。

先读 `安装与自检 <INSTALL.md>`_。代码仓库和卡内的程序 ZIP 是安装程序的两种来源，选一种即可。程序目录保留在运行酒馆的电脑或 Termux 家目录内。

目录说明
--------

* ``index.mjs`` 是独立的 SillyTavern 服务入口。缺少素材时在登录后的 ``/api/plugins/manosaba/setup`` 报告缺项，游戏接口不会假装就绪。
* ``install.mjs`` 校验离线资源包。只有服主显式使用 ``--apply`` 才会安装，不终止酒馆或其他进程。
* ``resource/rolecard/tavern-server`` 提供楼层编译、SQLite、审判与演出接口。``resource/rolecard/tavern-extension`` 是浏览器端扩展的源码，安装时生成完整文件集。
* ``resource/rolecard/service-download.js`` 是酒馆助手的卡内按钮。下载由用户点击触发。脚本不请求 GitHub 令牌，不执行系统命令。
* ``tools/package-service.py`` 从受审查的 Git 树生成程序 ZIP。``resource/rolecard/build-service-card.mjs`` 需要另备本地卡片源和匹配的 PNG 解析器。图片、音视频和原始剧本不会随代码同步。

提交之前
--------

默认不跟踪新文件。确认路径和内容后，在 ``.gitignore`` 添加单个文件的精确例外，再运行以下命令。

::

   git diff --cached --stat
   python -B tools/check-git-code.py
   node --test preview/verify/tavern-server/service-release.test.mjs

检查脚本只读取暂存树，拒绝额外文件、链接、二进制数据、超大文本和常见敏感内容。人工审查仍需确认新文件的内容及来源。不要强制添加被排除的文件。

本地程序包
----------

已提交的源码可按下列命令生成程序 ZIP。检查时使用新目录。

::

   python -B tools/package-service.py --ref HEAD --out output/node

生成素材包还需要开发者本机已有的原包、索引和打包依赖。程序包不包含这些素材，也不授予任何素材再发布许可。
