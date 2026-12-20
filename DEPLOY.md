# Snail Network 部署步骤（照着点就行）

## 你只需要做一件事：在 Render 网页里新建服务

代码已经上传到 GitHub 仓库：
https://github.com/Lhx2012119/snail-network

### 第 1 步：打开 Render 并登录

1. 手机或电脑浏览器打开 https://render.com
2. 点 Sign in，选择用 GitHub 登录（和你之前授权的是同一个 GitHub 账号）。

### 第 2 步：新建 Web Service

1. 登录后点右上角 New → Web Service。
2. 选择仓库 `Lhx2012119/snail-network`，点 Connect。
3. 页面里这样填：
   - Runtime：Node
   - Build Command：`npm install --omit=dev`
   - Start Command：`node server/server.js`
   - Plan：选 Free（免费）
4. 点底部 Deploy Web Service。

### 第 3 步：等部署完成

- 页面会显示部署进度，看到 "Live" 或网址出现就成功了。
- 复制 Render 给你的网址（类似 `https://snail-network.onrender.com`）。
- 用手机浏览器打开这个网址，注册账号、加好友、发消息。

### 可选：设置管理员密码

在 Render 服务页面的 Environment 里加一条：

- Key：`ADMIN_PASSWORD`
- Value：你自己的管理员密码

不设置也能用，默认管理员密码是 `000000`，建议部署后改掉。

## 注意事项

- **免费实例会休眠**：闲置一段时间后再打开，要等几十秒启动，属正常现象。
- **数据可能清空**：免费实例重启或重新部署后，聊天记录可能丢失；想长期保存需要付费磁盘或数据库。
- **注册码**：`SNAIL-LU1250`，两台手机都用它注册，互相加好友后即可聊天。

## 本地测试（可选）

```bash
node server/server.js
```

打开 http://127.0.0.1:8090/
