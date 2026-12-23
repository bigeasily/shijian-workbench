# 项目阅读与课设二次开发指南

检查日期：2026-12-11。开发分支：dev；main 保留原始基线 5b8b7a9。

## 架构结论

这是前后端分离、前端本地优先的个人工作台。Vue 在浏览器运行，Spring Boot 单独监听 8080，通过 HTTP JSON API 通信。未登录时数据保存到 localStorage，后台不可用时仍能使用本地任务管理。登录后才使用 MySQL 云同步。宣传页与工作台也是独立入口，但宣传页不是后端。

```mermaid
flowchart LR
  UI[Vue 工作台 5188] --> Local[localStorage]
  UI -->|fetch /api，Vite 代理| API[Spring Boot 8080]
  API -->|JPA / Hibernate| DB[MySQL 8]
```

## 实际技术栈

| 部分 | 技术 | 代码入口与职责 |
| --- | --- | --- |
| 页面 | Vue 3.5、TypeScript 5.7、Composition API、SFC | web/src/App.vue；用响应式索引切换菜单，没有 Vue Router |
| UI | Element Plus 2、Element Plus Icons、Lucide | 表单、弹窗、日历与图标；没有 ECharts |
| 状态 | Vue ref/reactive/computed/watch | web/src/data；没有 Pinia/Vuex |
| 本地存储 | localStorage、JSON 导入导出 | taskStore.ts、taskBackup.ts、theme.ts、healthReminders.ts |
| 网络 | 原生 fetch、Bearer Token | cloudSync.ts；没有 Axios |
| 工程 | Node 24、npm、Vite 6、vue-tsc、自动导入插件 | 根 package.json、web/vite.config.ts |
| 服务 | Java 21、Spring Boot 4.2、Spring MVC | server/pom.xml、auth 与 user 包 |
| 持久化 | Spring Data JPA、Hibernate、MySQL Connector/J、MySQL 8 | Repository 接口及 Entity；没有 MyBatis、Redis |
| 校验与密码 | Jakarta Validation、使用 BCrypt 哈希 | AuthController、PasswordConfig |
| 鉴权 | 自定义 HMAC-SHA256 签名令牌、Servlet Filter | TokenService、TokenFilter；不是标准 JWT，也没有完整 Spring Security 过滤链 |
| 序列化 | Jackson 3（tools.jackson 包） | SyncController；升级或降级 Boot 时须关注 API 兼容 |
| 宣传和部署 | HTML/CSS/原生 JS、GitHub Actions、GitHub Pages | site、scripts、.github/workflows/pages.yml |
| 数据库容器 | Docker Compose mysql:8.0 | compose.yaml；Docker 非本地功能必需 |

具体安装版本以 package-lock.json、npm ls 和 Maven 依赖树为准。desktop 与 mobile 仅有说明文件，没有实现桌面应用或 Android 应用。

## 主要代码与数据流

- TaskBoard：增删改、关键词和颜色筛选、完成状态、固定与 Pointer Events 拖动排序。QuickCapture 复用 TaskFields 表单。
- taskStore：全局响应式任务数组；深度 watch 写入 localStorage。月历使用同一数组，按 completedOn 聚合。
- ReviewCalendar：日历、月度统计、每日详情和键盘导航；示例任务默认不计入真实统计。
- healthReminders：页面内每 15 秒检查通知；通过 Notification API 发消息，页面关闭后不会继续定时执行，不能等同于后端定时任务。
- cloudSync：变化后防抖 700ms 上传快照，每 8 秒拉取一次。注册后上传本地数据，已有账号登录后载入云端快照。
- 当前 JSON 备份包含任务和主题；健康提醒设置参与云同步，但不包含在导出的备份中。

## 后端接口与数据库

| 方法与路径 | 功能 | 认证 |
| --- | --- | --- |
| POST /api/auth/register | 注册；用户名转小写，密码使用 BCrypt 哈希存储 | 无 |
| POST /api/auth/login | 登录并返回令牌 | 无 |
| GET /api/sync | 查询当前账号快照 | Bearer |
| PUT /api/sync | 整份替换当前账号快照，最大 1MB | Bearer |

当前只有两张业务表：user_account（id、username、password_hash、created_at）和 user_snapshot（user_id、data_json LONGTEXT、updated_at）。后者以用户 ID 为主键，实体没有声明外键关系。数据库由 Hibernate ddl-auto=update 自动建表。

任务并没有独立 SQL 表，也没有 /api/tasks 接口；任务搜索、统计和排序都在浏览器完成。云同步是整份快照覆盖，没有版本冲突校验，多个设备同时操作可能覆盖彼此的数据。后端仅检查快照为对象和整体大小，未严格校验每个任务字段。

## 本机启动

本次使用 Node 24.14.1、npm 11.11.0、Maven 3.9.9、IDEA 附带 JBR 21.0.3、已安装的 MySQL 8.0.37。本机 3306 已占用，因此在 .runtime/mysql-data 创建独立数据库实例，监听 127.0.0.1:13306；不修改原有实例。

三个终端分别运行：

```powershell
# 首次检出安装前端依赖
npm ci
# 终端一：数据库（当前已初始化）
.\scripts\dev-windows.ps1 database
# 终端二：Java API
$env:JAVA_HOME = 'D:\Program Files\JetBrains\IntelliJ IDEA 2024.2.1\jbr'
.\scripts\dev-windows.ps1 backend
# 终端三：工作台
.\scripts\dev-windows.ps1 frontend
```

打开 http://127.0.0.1:5188。运行中的服务不能重复占用同一端口；前台启动的服务可用 Ctrl+C 停止。

本地数据库为 shijian，用户名 shijian，开发密码见 server/src/main/resources/application.yml 的默认配置。Navicat 连接地址 127.0.0.1、端口 13306。这些仅用于本地开发。TOKEN_SECRET、DB_PASSWORD 等配置仍支持环境变量，Maven 不会自动加载 .env。

若在另一台机器首次启动：推荐按 README 使用 Docker Compose；若用脚本，需先安装 MySQL、配置 PATH、用 mysqld --initialize-insecure 在项目 .runtime/mysql-data 初始化独立数据目录，再启动该实例，通过 mysql 客户端创建 shijian 数据库与用户并给 root 设置密码。脚本不会自动初始化或重置数据库。

npm run build 会执行类型检查并构建完整站点到 product-site/dist；npm run build:web 单独构建工作台。GitHub Pages 工作流仅发布静态前端，不会发布 Java 服务和 MySQL。生产部署需额外提供 API 服务，并用反向代理转发 /api 或在构建时设置 VITE_API_BASE_URL。

## 课设建议

建议题目：基于 Vue 3 与 Spring Boot 的大学生学习任务与复盘管理系统。可以复用现有界面、表单、日历和主题，将通用工作台改成有明确学习业务的系统。

优先做以下三个闭环，工作量适合个人期末课设：

1. 课程与任务管理：增加课程、截止日期、优先级、任务状态；后端实现按用户隔离的任务 CRUD、分页、筛选与校验。
2. 学习计划与复盘：增加完成时间、预计/实际耗时、逾期列表、周/月完成率；统计通过数据库查询接口返回。
3. 账号与数据管理：统一错误响应、接口文档、登录过期处理、导入导出；补充用户隔离和权限校验测试。

建议表结构为 user_account、course、task、user_preference；task 包含 user_id、course_id、title、content、priority、status、due_at、completed_at、sort_order、created_at、updated_at。多对多标签需要额外 tag 与 task_tag 表，按时间余量再做。

建议按 controller → service → repository 分层，把任务业务规则移到 Service。保留匿名本地模式需要明确登录时的数据迁移规则；时间有限时，可将课设业务明确为登录后使用数据库，避免维护两套写入逻辑。

可选加分项：学习时长统计图、番茄钟、标签、软删除恢复、乐观锁版本冲突。多人协作、复杂权限、真正离线同步、桌面/Android 客户端会显著扩大范围，不建议同时纳入首次课设。

验收应至少覆盖：注册登录、任务 CRUD、课程过滤、完成与复盘统计、刷新后持久化、两个账号互不可见、非法输入及未登录访问被拒绝。当前仓库未提供自动化业务测试；前端构建通过不等于业务全量验收通过。

## Git 与许可证

后续开发、提交和推送使用 dev → origin/dev。main 是保留的原始基线；需要发布时再评审合并。切分支前先提交或妥善保存工作区改动，未提交文件会随工作区保留，并非由分支天然隔离。

项目采用 MIT 许可证。二次开发与分发应保留原许可证和版权声明；课设报告应列明开源基础、自己的修改范围、数据库设计与验证记录。


## 本次实测结果

- npm ci 成功安装 104 个依赖包，npm ls --depth=0 无缺失项。
- npm run build 通过，包含 vue-tsc 类型检查和完整静态站点构建。
- Chrome 中验证任务看板和月历复盘可以正常显示与切换。
- 使用 Java 21 执行 Maven package 成功；当前仓库没有业务测试，本次构建使用 skipTests，不代表通过自动化测试套件。
- Spring Boot 在 8080 启动并连接独立 MySQL 8.0.37（13306），自动生成两张表。
- 经 5188 的 /api 代理完成注册、登录、PUT 快照与 GET 回读，内容一致；未带令牌访问同步接口返回 401。
- 临时验证账号及快照已清理。没有进行真实多设备并发、拖动排序全流程、通知授权与 JSON 导入全量验收。
- 当前后台服务 PID：前端 15552、MySQL 17448、Java 36112。PID 仅对本次运行有效。日志位于 .runtime/；停止可先确认对应进程，再用 Stop-Process -Id 指定 PID。

本次 Maven 下载遇到额外仓库等待，通过 .runtime/maven-settings.xml 将请求限定至 Maven Central 完成构建。如重现，可使用 mvn -s .runtime/maven-settings.xml -f server/pom.xml package；此文件仅为本机临时配置，不提交。
