# Snail Network

一个零依赖的 Node 聊天应用：账号、好友关系、消息由服务端 JSON 文件保存，前端是单页 HTML。

## 本地启动

```bash
node server/server.js
```

默认监听 `http://0.0.0.0:8090`，浏览器打开 `http://127.0.0.1:8090/` 即可。

## 目录结构

- `index.html` / `app.js` / `style.css`：前端页面与交互
- `server/server.js`：后端服务（Node 内置 `http`，无第三方依赖）
- `server/data/db.json`：账号、邀请码、好友、消息、会话，首次运行自动生成
- `render.yaml`：Render 免费 Web Service 部署配置
- `DEPLOY.md`：公网部署步骤

## 后端接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/check-invite` | 校验邀请码，返回 register/login/universal 模式 |
| POST | `/api/verify` | 二级密码核验，成功后下发会话 token |
| POST | `/api/logout` | 注销当前会话 |
| GET | `/api/me` | 当前账号信息 |
| GET | `/api/accounts` | 可添加的账号列表 |
| POST | `/api/friends/add` | 双向添加好友 |
| GET | `/api/friends` | 好友列表 |
| GET | `/api/messages?peerId=` | 与某好友的聊天记录 |
| POST | `/api/messages/send` | 发送消息 |
| POST | `/api/profile/name` | 修改昵称 |

## 安全要点

- 密码用 scrypt 加盐哈希存储，不存明文。
- 登录后下发随机 session token，接口用 `Authorization: Bearer` 鉴权，会话 7 天过期。
- 静态页面（HTML/CSS/JS）对未登录用户开放，`/api/` 接口才需要鉴权。

## 当前边界

- **前端已接线**：`app.js` 通过 `/api/friends`、`/api/messages`、`/api/messages/send` 与服务端通信，当前聊天每 3 秒轮询，好友列表每 9 秒刷新；跨手机实时收发需要服务端持续运行。
- **管理员默认密码**：`SNAIL-ROOT` 对应二级密码 `000000`，公网部署前建议通过 `ADMIN_PASSWORD` 环境变量改成强密码。
- **免费实例数据易失**：Render 免费实例休眠/重启后，本地 JSON 可能被清空；长期保存需要持久磁盘或托管数据库。
- **本地 `127.0.0.1` 不可被手机访问**：手机端需要公网地址或内网穿透。
