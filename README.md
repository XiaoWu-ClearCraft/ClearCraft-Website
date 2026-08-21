# ClearCraft 官网后端（Node 版）

ClearCraft 官网后端：基于 **Fastify + TypeScript** 从原 PHP 版完整重写，并合并 React 前端为单一仓库。保留 YAML 配置格式，接口协议与响应结构保持兼容，可直接替换原 PHP 后端。

## 特性

- **统一 SPA 托管**：React 前端（Vite + Tailwind + HeroUI）按域名自动分流主页 / 控制台 / LiteBans / OAuth 视图
- **完整 API**：登录（传统 + Microsoft / Yggdrasil 第三方）、Token 刷新/校验、用户信息与排行榜、头像、礼包码（RCON 发奖）、LiteBans 查询、封禁申诉（附件 + 邮件通知）、通知、管理后台（用户 / 插件 / 文件 / 资源权限）
- **原生 MCPing**：`/api/server/status` 基于 Minecraft 服务器列表 Ping 协议直连查询服务器状态，**优先解析 `_minecraft._tcp` SRV 记录**，无 SRV 才回退 `host:port`；支持 1.7+ 现代协议与 legacy 0xFE 降级，MOTD 彩色（§ 颜色码 / Chat Component / §x RGB 渐变）渲染
- **OAuth2**：手写 authorization_code + refresh_token，兼容原 league 表结构
- **插件系统**：`plugins/<名称>/` 目录即插件，支持 API 路由、页面路由（含 host/通配）、UI 组件注入（`/api/plugin-ui`），启停即时生效
- **WebSocket 实时通知**：`/ws/notifications` 长连接推送，铃铛角标实时更新，前端零轮询
- **host / suffix 双路由**：Api / dashboard / LiteBans / resource 均支持独立域名或路径后缀两种访问方式
- **多数据库直连**：ClearCraft_SQL / CMI / HyperZoneLogin / LiteBans / SimpleTitle / 网站库，全部 mysql2 连接池
- **安全**：Argon2id 密码（与 PHP 互认）、SHA-256 哈希 Token、CORS 白名单、来源校验、限流

## 技术栈

| 层 | 技术 |
|---|---|
| 后端 | Node.js ≥ 22、Fastify 5、TypeScript |
| 数据库 | MySQL（mysql2）、多库连接池 |
| 配置 | YAML（js-yaml），沿用原 config.yml 结构 |
| 前端 | Vite、React 19、Tailwind CSS 4、HeroUI、react-router |
| 实时 | ws（WebSocket 推送） |
| 其他 | argon2、marked、nodemailer、adm-zip |

## 目录结构

```
clearcraft/
├── server/                 # 后端（Fastify + TS）
│   └── src/
│       ├── index.ts        # 入口：路由/WS/静态托管
│       ├── config.ts       # YAML 配置加载
│       ├── db.ts           # 多库连接池
│       ├── auth.ts         # Token 校验/签发
│       ├── hub.ts          # WebSocket 实时推送中枢
│       ├── router.ts       # host/suffix 前端路由 + 静态资源
│       ├── time.ts         # 本地时间工具（与 PHP date() 一致）
│       ├── api/            # 各业务 API
│       └── plugin/         # 插件系统（加载/收集器/类型）
├── web/                    # 前端（Vite React）
├── plugins/                # 插件目录（见下方说明，不入库）
├── public/                 # 静态资源（favicon 等）
├── storage/                # 运行时数据（不入库）
├── config.yml              # 站点配置（不入库，参考 example-config.yml）
├── example-config.yml      # 配置示例（含默认值与完整注释）
└── pnpm-workspace.yaml     # pnpm workspace（server + web）
```

## 快速开始

### 1. 环境要求

- Node.js ≥ 22（建议 24/26）
- pnpm ≥ 10（`npm i -g pnpm`）
- MySQL（按 config.yml 配置的库）

### 2. 安装依赖

```bash
pnpm install
```

> 原生模块 argon2 / esbuild 需允许构建脚本。pnpm 11 在 `pnpm-workspace.yaml` 中已配置 `allowBuilds`；若提示 `ERR_PNPM_IGNORED_BUILDS`，执行：
> ```bash
> pnpm rebuild argon2 esbuild
> ```

### 3. 配置

```bash
cp example-config.yml config.yml
# 编辑 config.yml：数据库、RCON、SMTP、域名、CORS 白名单等
```

- **必须**：`WebSite.Database`（网站业务库，程序会自动建表）、`Game.Database.ClearCraft_SQL`
- 域名需能解析到本机（www / dashboard / ban / api / resource / docs）

### 4. 构建前端

```bash
pnpm --filter web run build:prod   # 产物输出到 web/dist（base=/dashboard-assets/）
```

**API 入口配置**：前端默认使用相对路径 `/api/*`（与站点同源）。如需统一走独立 API 子域（如 `api.clearcraft.cn`），构建时设置环境变量：

```bash
VITE_API_BASE=https://api.clearcraft.cn pnpm --filter web run build:prod
```

此时所有 API 请求跨域发往该子域；后端已开启对应 CORS（`CORSAllowedOrigins`），子域需反代到同一 Node 服务。

> 注意：当 `WebSite.Api.type: host` 时，`/api/*` 前缀模式会被禁用（返回 404），API 只能经 api 子域（根路径）访问；只有 `suffix` 模式才启用 `/api/*` 前缀。

### 5. 启动

```bash
pnpm start        # 即 tsx server/src/index.ts，默认 0.0.0.0:3000
```

或自定义端口：`PORT=8080 pnpm start`

### 6. 验证

```bash
curl http://127.0.0.1:3000/api/home/config     # 主页配置（需 HomePage 插件）
curl -H 'Host: www.example.com' http://127.0.0.1:3000/   # React 主页
curl -H 'Host: api.example.com' http://127.0.0.1:3000/    # API 根信息
```

## 部署指南

### Nginx 反向代理（含 WebSocket）

```nginx
server {
    listen 443 ssl http2;
    server_name www.example.com dashboard.example.com ban.example.com api.example.com resource.example.com;

    # ... ssl 证书配置 ...

    location /ws/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

> 所有域名反代到同一个 Node 服务即可，服务内部按 `Host` 头分流。**务必转发 `/ws/` 的 Upgrade 头**，否则浏览器 WebSocket（实时通知）连不上。

### 1Panel 容器（可选）

1Panel 的 Node 应用可直接挂载 `/app` 指向本项目目录。若容器内 `pnpm install` 报
`ERR_PNPM_IGNORED_BUILDS` 或 `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`：

- 在 1Panel 环境变量中添加 `CI=true`
- 确保 `pnpm-workspace.yaml` 存在（本仓库已含）

### 后台进程 / 守护

```bash
# systemd 或 pm2 示例
nohup pnpm start > /var/log/clearcraft.log 2>&1 &
# pm2: pm2 start server/src/index.ts --name clearcraft --interpreter ./node_modules/.bin/tsx
```

## 插件开发

插件目录：`plugins/<插件名>/`

```
plugins/MyPlugin/
├── plugin.yml        # 清单：name/version/main/dependencies
├── main.ts           # 入口，默认导出一个插件实例
└── config.yml        # 插件自己的配置（可被后台「插件设置」编辑）
```

`main.ts` 示例：

```ts
import { BaseService, apiRoutes, addUiInjection } from '../../server/src/plugin/collectors.js'
import type { PluginConfigField } from '../../server/src/plugin/types.js'

class MyPlugin extends BaseService {
  getConfigSchema(): Record<string, PluginConfigField> {
    return { greeting: { label: '问候语', type: 'text', default: '你好' } }
  }
  getStorageDir(): string | null { return 'my_plugin' }
  onLoad(): void {
    apiRoutes.set('my/hello', (req, reply) => this.jsonOut(reply, 200, { msg: this.pluginConfig().greeting }))
    addUiInjection({ slot: 'home-my', component: 'MyComponent', props: {} })
  }
  onEnable(): void {}
  onDisable(): void {}
}
export default new MyPlugin(import.meta.dirname)
```

- 继承 `BaseService` 可获得 `pluginConfig()` / `systemConfig()` / `dbConn()` / `dbPrefix()` / `jsonOut()` / `curlGet()` / `curlPost()`
- `ApiRouteCollector`（`apiRoutes.set`）注册 API 路由（自动挂 `/api` 前缀）
- `pageRoutes` 注册页面路由（支持 `host` 或 `route/*` 通配）
- `addUiInjection` 注册前端组件注入，前端需在 `web/src/plugins/registry.tsx` 注册同名组件
- 禁用/启用插件：在插件目录创建/删除 `.disabled` 标记文件（后台「插件管理」可操作），`/api/plugin-ui` 实时过滤

## 通知实时推送

- 后端 `NotificationAPI.send()` 写入成功后推送 `{type:'notification:new'}`
- 已读/删除后推送 `{type:'unread', unread}`
- 前端 `useUnreadNotifications` 连接 `wss://<host>/ws/notifications`，首帧发送
  `{type:'auth', token}` 认证；收到事件才拉取数据，无轮询，断线自动重连

## 版本控制说明

以下内容**不纳入 git**（见 `.gitignore`）：

- `config.yml`：含数据库密码、SMTP 凭据、密钥等，请用 `example-config.yml` 模板自行创建
- `plugins/`：含插件私密配置（如 DeepSeek Cookie、爱发电 Token），按部署环境独立管理
- `storage/`：运行时数据（头像缓存、静态页面、文档内容、申诉附件）

克隆仓库后需：创建 `config.yml` → 准备 `plugins/`（自带插件或按上方插件开发说明编写）→ `pnpm install` → 构建前端 → 启动。

## 常见问题

- **登录后立即提示"登录已过期"**：时区问题。确保运行环境 `TZ=Asia/Shanghai`（`server/src/index.ts` 已默认设置），不要使用 `toISOString()` 生成时间戳。
- **资源站图片空白**：若曾因流式发送返回过 0 字节，浏览器可能缓存了空响应；已改为缓冲发送并给 ETag 加入 mtime，刷新一次即可。
- **数据库连接失败**：确认 `config.yml` 中数据库主机可解析、账号权限正确；程序会跳过不可用库并打印日志，不影响启动。

## 许可证

保留版权声明，遵循原项目开源约定。
