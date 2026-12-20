# Snail Network 部署说明

## 你需要准备
- 一个免费托管平台账号（Render）。
- GitHub 账号；部署时把本工程代码上传到仓库。

## 部署步骤
1. 打开 Render，新建 Web Service。
2. 连接 GitHub 仓库，选择本工程。
3. 运行时选 Node，启动命令：`node server/server.js`。
4. 环境变量：
   - `DATA_DIR=/var/data/snail-network`
   - `ADMIN_PASSWORD=换成你自己的管理员密码`
5. 部署完成后，复制 Render 给你的公网地址。
6. 浏览器打开该地址即可使用；账号、好友、消息保存在后端。

## 本地测试
1. 进入工程目录。
2. 运行：`node server/server.js`
3. 打开：`http://127.0.0.1:8090/`

## 注意
- 免费实例闲置后会休眠，再次打开需要等待启动。
- 免费实例重启后本地 JSON 数据可能被清空；长期保存账号和消息需要持久磁盘或托管数据库。
- 管理员默认密码必须在部署前修改。
