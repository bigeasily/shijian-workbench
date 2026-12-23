# AI 交接文档

> 写给下一个接手本项目的 AI 开发者。读完这一份，你应该能知道：项目是什么、怎么跑起来、代码在哪、上一轮对话里做了什么、还有什么没做。
>
> 最后更新：2026-12-23（分支 `dev`，最新提交 `371be8e`）

---

## 1. 项目一句话

**事间（shijian-workbench）**：一个**本地优先**的个人工作台。随手记下待办（今天/以后要做的事），在月历里回顾做完的事，顺带给喝水和走动留个提醒。无需登录即可本地使用；登录后任务/主题/提醒设置可同步到 MySQL，多设备继续用。

- 仓库：用户 fork 自 `itcwc/shijian-workbench`，自己的远端是 **`github.com/bigeasily/shijian-workbench`**（本地 `origin`）。**给用户的 clone/拉取命令一律用 bigeasily 地址，不要用上游 itcwc。**
- 许可证：MIT（二次开发需保留原版权声明）。
- 分支策略：`dev` 是开发分支（当前所在）；`main` 保留原始基线 `5b8b7a9`。提交/推送走 `dev → origin/dev`。

## 2. 技术栈

| 层 | 技术 | 说明 |
| --- | --- | --- |
| 页面 | Vue 3.5 + TypeScript 5.7 + Composition API + SFC | 单页 `web/src/App.vue`，用响应式索引切换菜单，**没有 Vue Router** |
| UI | Element Plus 2 + Element Plus Icons + Lucide | 表单、弹窗、日历、图标；**没有 ECharts** |
| 状态 | Vue `ref/reactive/computed/watch` | `web/src/data/`，**没有 Pinia/Vuex** |
| 本地存储 | localStorage + JSON 导入导出 | `taskStore.ts` / `taskBackup.ts` / `theme.ts` / `healthReminders.ts` |
| 网络 | 原生 `fetch` + Bearer Token | `cloudSync.ts`，**没有 Axios** |
| 工程 | Node 24、npm、Vite 6、vue-tsc、unplugin 自动导入 | 根 `package.json`、`web/vite.config.ts` |
| 后端 | Java 21、Spring Boot 4.2、Spring MVC | `server/pom.xml`，`auth` 与 `user` 包 |
| 持久化 | Spring Data JPA + Hibernate + MySQL 8 | 实体 + Repository，**没有 MyBatis/Redis** |
| 校验/密码 | Jakarta Validation、BCrypt | `AuthController`、`PasswordConfig` |
| 鉴权 | 自定义 HMAC-SHA256 令牌 + Servlet Filter | `TokenService`、`TokenFilter`；**不是标准 JWT**，没有完整 Spring Security 过滤链 |
| 序列化 | Jackson 3（`tools.jackson` 包） | `SyncController`；升降级 Boot 时注意 API 兼容 |
| 部署 | Docker Compose（mysql:8.0 + app）、Nginx、GitHub Pages | `compose.yaml`、`Dockerfile`、`deploy/`、`.github/workflows/pages.yml` |

> 具体版本以 `package-lock.json`、`npm ls`、Maven 依赖树为准。`desktop/`、`mobile/` 只有说明文件，**没有实际实现**。

## 3. 功能清单

- **任务管理**：增删改；按关键词、颜色（5 色：绿/橙/红/蓝/灰）、完成状态筛选；置顶（图钉，置顶后不可拖动）；Pointer Events 拖动排序。任务字段：`id, title, content, done, completedOn, pinned, color, createdAt`。
- **快捷记录**：可拖动的悬浮按钮 `QuickCapture.vue`，靠近窗口边缘会吸附；复用 `TaskFields.vue` 表单。
- **月历复盘**：`ReviewCalendar.vue`，按日期和彩点查看已完成任务（按 `completedOn` 聚合），支持颜色筛选、悬停预览、键盘导航、月度统计；示例任务默认不计入真实统计。
- **健康提醒**：`HealthReminders.vue` + `healthReminders.ts`，分别设置喝水和走动的时段与间隔；页面内每 15 秒检查一次，通过浏览器 Notification API 提醒。**页面关闭后不会继续**，不是后端定时任务。
- **主题**：浅色/暗色（`theme.ts`，`ThemeSettings.vue`）。
- **数据备份**：`DataBackup.vue` + `taskBackup.ts`，导出/导入 JSON（格式 `workbench-backup`，version 1，含 `tasks` 与 `theme`；**不含健康提醒**）。
- **云同步**：`CloudAccount.vue` + `cloudSync.ts`。注册后上传本地数据；登录已有账号会用云端快照替换本地；本地变化防抖 700ms 上传，每 8 秒拉取一次。会话存 localStorage（token + username）。

## 4. 目录与关键文件

```text
web/                 Vue 工作台源码（入口、Vite 与 TS 配置）
  src/App.vue        主壳：侧边菜单 + 视图切换（无路由）
  src/components/    TaskBoard / ReviewCalendar / QuickCapture / TaskFields /
                     TaskColorFilter / TaskColorPicker / HealthReminders /
                     ThemeSettings / DataBackup / CloudAccount
  src/data/          taskStore.ts  taskBackup.ts  theme.ts
                     healthReminders.ts  cloudSync.ts
  src/styles.css     全局样式（601 行）
site/                宣传页（纯 HTML/CSS/JS，独立入口，不是后端）
desktop/ mobile/     桌面/移动客户端预留，空壳
packages/brand/      两端共用的品牌标识
scripts/             构建脚本、dev-windows.ps1
docs/                设计审计、交付、课设指南、本交接文档
server/              Spring Boot 后端（Java 21）
  src/main/java/com/shijian/server/
    ShijianServerApplication.java
    auth/   AuthController TokenService TokenFilter PasswordConfig WebConfig
    user/   SyncController UserAccount(UserAccountRepository) UserSnapshot(UserSnapshotRepository)
  src/main/resources/application.yml
  target/shijian-server-1.0.0.jar   ← 已构建的 jar（12-16 构建，源码之后未变）
```

## 5. 后端接口与数据库

| 方法与路径 | 功能 | 认证 |
| --- | --- | --- |
| `POST /api/auth/register` | 注册；用户名转小写，密码经 BCrypt 哈希存储；返回 `{token, username, created}` | 无 |
| `POST /api/auth/login` | 登录并返回令牌 | 无 |
| `GET /api/sync` | 查询当前账号快照 | Bearer |
| `PUT /api/sync` | 整份替换当前账号快照，最大 1MB | Bearer |

- 只有两张业务表：`user_account(id, username, password_hash, created_at)` 和 `user_snapshot(user_id, data_json LONGTEXT, updated_at)`，由 Hibernate `ddl-auto: update` 自动建表。
- **任务没有独立 SQL 表，也没有 `/api/tasks` 接口**；搜索、统计、排序都在浏览器完成。
- 云同步是**整份快照覆盖**，无版本冲突校验，多设备同时操作可能互相覆盖；后端只校验快照是对象和整体大小，不严格校验每个任务字段。
- 配置项在 `application.yml`：`SERVER_PORT`(8080)、`DB_URL`、`DB_USERNAME`(shijian)、`DB_PASSWORD`、`TOKEN_SECRET`、`TOKEN_DAYS`(30)、`CORS_ORIGIN`。全部支持环境变量覆盖，冒号后是本地开发默认值。

## 6. 本地启动（Windows）

**环境**：Node 24 + npm；Java 21；MySQL 8（本机 3306，服务 MySQL80 已安装）。

**Java 21 来源**（本机系统默认 java 是 1.8、`JAVA_HOME` 指向 corretto 17，都跑不了 Spring Boot 4）：

```text
C:\Users\dell\AppData\Roaming\.minecraft\runtime\java-runtime-delta\bin\java.exe   (OpenJDK 21.0.7)  ✅ 用它
C:\Users\dell\AppData\Roaming\.minecraft\runtime\java-runtime-epsilon\...          (Java 25)         不用
```

**启动前端**：

```powershell
npm run dev            # Vite 固定 127.0.0.1:5188，/api 代理到 http://localhost:8080
```

**启动后端**（关键：必须设 `DB_PASSWORD`）：

```powershell
$rt = "C:\Users\dell\AppData\Roaming\.minecraft\runtime\java-runtime-delta"
$env:JAVA_HOME = $rt
$env:DB_PASSWORD = "<本地 MySQL 中 shijian 用户的密码>"
& "$rt\bin\java.exe" -jar server/target/shijian-server-1.0.0.jar
# 或：& "$rt\bin\mvn.cmd" -o -f server/pom.xml spring-boot:run
```

- 本机 MySQL 里 `shijian@localhost` / `shijian@127.0.0.1` 的密码在上一轮对话中被重建为 **`123456`**（root 密码同样是它）。`application.yml` 里的默认密码是另一个值，**所以不设 `DB_PASSWORD` 会报 `Access denied for user 'shijian'@'localhost'`**。
- 数据库 `shijian`（utf8mb4）已建好，空库状态，表由 Hibernate 启动时自动创建。
- 日志写到 `.backend-run.log` / `.frontend-run.log`（`*.log` 已被 `.gitignore` 忽略）。
- `npm run dev` 启动时 `unplugin-auto-import` / `unplugin-components` 会重写 `web/auto-imports.d.ts`、`web/components.d.ts`，属正常生成文件变动。

**验证链路**：`http://127.0.0.1:5188/` 返回 200；`POST http://127.0.0.1:5188/api/auth/register` 返回 201 + token 即前后端代理+DB 全通。

**其他命令**：`npm run typecheck`（vue-tsc）、`npm run build:web`（构建工作台到 `dist/`）、`npm run build`（完整站点，含类型检查）、`npm run dev:site`（宣传页 5189）、`npm run preview:site`（5181）。

> 若要在另一台机器首次启动：优先按 README 用 Docker Compose；或用 `scripts/dev-windows.ps1`（database/backend/frontend），但需自行初始化 MySQL 数据目录与账号，脚本不会自动建库。

## 7. 服务器部署（Docker）

- 只需 Linux 服务器装 Docker Engine + Compose 插件，本机不需要 Docker（本开发机没装 Docker）。
- 镜像内同时跑 Nginx（托管 `dist/` 并反代 `/api`）和 Spring Boot；MySQL 单独容器，数据在命名卷 `shijian_mysql`。

```sh
git clone https://github.com/bigeasily/shijian-workbench.git && cd shijian-workbench
cp .env.example .env    # 改 DB_PASSWORD / MYSQL_ROOT_PASSWORD / TOKEN_SECRET（openssl rand -base64 48）
docker compose up -d --build
```

- 默认只监听宿主机 `127.0.0.1:80`（`APP_PORT` 可改）；公网需在前面加 Nginx/Caddy 做 HTTPS 反代，或放行端口。
- 更新：`git pull && docker compose up -d --build`。`docker compose down` 只停容器；`down -v` 会连数据卷一起删，慎用。
- **本机「密码不一致」错误不影响 Docker 运行**：compose 里 `app` 通过 `.env` 的 `DB_PASSWORD` 连 `mysql` 容器，密码同源一致。唯一要提醒用户的是：MySQL 官方镜像只在**首次创建数据卷**时用 `MYSQL_PASSWORD` 初始化账号，之后改密码不生效，需 `ALTER USER` 或重建卷。

## 8. 本对话（历次协作）做了什么

按时间顺序，便于理解仓库当前状态的由来：

1. **手机/iPad 响应式适配**：改 `TaskBoard.vue`（图钉移到右上角、≤640px 工具栏两行）、`TaskColorFilter.vue`（`el-select` 宽度由 `--el-select-width:100%` 变量驱动，需一并覆盖变量）、`main.ts` 等；`npm run build:web` 通过；CDP 脚本在 390×844 / 810×1080 / 1080×810 / 1280×800 截图验证无横向溢出。提交 `e1bf24c`，推送 `origin/dev`。
2. **导出本机数据**：从 Chrome `Local Storage\leveldb` 的 `.log` 解析出 11 项任务（4 未完成 + 7 已完成含示例），生成 `workbench-backup` v1 JSON 给用户导入云端（云端无主题/提醒数据）。
3. **fork 地址修正**：`README.md` clone 地址、`site/index.html` GitHub 链接改为 `bigeasily`（保留 `itcwc.github.io` 演示链接），提交 `371be8e`。
4. **课设方向**：已有 `docs/COURSE_PROJECT_GUIDE.md` 给出基于现有代码的课设题目与三个闭环建议（课程与任务 CRUD、学习计划与复盘、账号与数据管理）及推荐表结构 `user_account / course / task / user_preference`。
5. **启动前后端**：Vite 在 5188；后端先后用 PyCharm JBR 21 与 Minecraft Java 21 尝试，均因 `Access denied for user 'shijian'@'localhost' (using password: YES)` 失败；后用户重建 MySQL `shijian` 库/账号，密码为 `123456`，用 Minecraft Java 21 + `DB_PASSWORD=123456` 启动成功（Tomcat 8080，`Started ShijianServerApplication`，注册接口 201）。
6. **停服务释放资源**：终止 Vite（PID 49148 及其子进程）与后端 Java（PID 50440），确认 5188/8080 无监听、无残留 node/java；MySQL 服务（3306，PID 9204）未动，数据保留。
7. **本交接文档**：`docs/AI_HANDOFF.md`（本文件）。

## 9. 待办 / 已知问题 / 下一步建议

- [ ] **是否改 `application.yml` 默认密码**：上次询问用户「改默认密码为 123456 还是保持现状、启动时设环境变量」，用户未明确答复；目前保持现状（推荐，避免仓库写明文密码）。
- [ ] 云同步无冲突校验，多设备同时编辑可能覆盖；可加版本号/乐观锁。
- [ ] 后端没有自动化业务测试；`npm run build` 通过 ≠ 业务验收。
- [ ] 后端只有 `auth` 和 `user` 两个包，任务全在前端 localStorage，没有 `/api/tasks`；如做课设需按 `COURSE_PROJECT_GUIDE.md` 把任务 CRUD、分页、筛选、校验迁到后端。
- [ ] 健康提醒依赖页面打开；如需后台提醒要加后端定时任务/推送。
- [ ] 导出备份不含健康提醒设置（云同步里含），如需完整备份可补。
- [ ] `desktop/`、`mobile/` 尚未实现。

## 10. 给下一个 AI 的注意事项

- **不要用上游 itcwc 的地址**给用户 clone/拉取命令，用 `github.com/bigeasily/shijian-workbench`。
- 启动后端**必须带 Java 21**（Minecraft 的 `java-runtime-delta`）和 **`DB_PASSWORD`**，否则连不上 MySQL。
- 前端固定端口 5188（`strictPort: true`），避免与本机其他 Vite 项目（如 5173）串台。
- 本地 `.env`、日志 `.log` 已被 gitignore，不要提交；`.env.example` 只写变量名。
- 端口/进程：5188 前端、8080 后端、3306 MySQL。停服务前先确认 PID 与命令行，别误杀其他 node/java（Codex、DSH 自身也跑 node）。
- 更多历史设计记录见 `docs/DESIGN_AUDIT.md`、`docs/FEATURE_REQUIREMENTS_REPORT.md`、`docs/REVIEW_UPDATE_REPORT.md`、`docs/VISUAL_UPDATE_REPORT.md`、`docs/PROJECT_STRUCTURE.md`。
