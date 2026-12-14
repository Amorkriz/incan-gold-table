# 印加宝藏 · 联机助手

[打开在线助手](https://cogniflux.me/incan-gold/) · [GitHub 仓库](https://github.com/Amorkriz/incan-gold-table)

这是一个非官方的实体桌游辅助工具。大家用手机加入同一间房，秘密选择继续或撤退，一起看结果，由房主记录分数。**请自备实体牌和规则书。** 项目不含原版卡图、说明书或其他原版素材，也不会自动翻牌、分配宝藏、判定灾难或结算胜负。

## 一起使用

1. 房主输入昵称建房，把四位房间号、邀请链接或二维码分享给朋友。每间房最多 8 人，房间号只适合熟人之间分享。
2. 房主可在大厅添加或移除电脑、移出成员和转交房主。至少 2 人且所有人在线、就绪后可以开桌。电脑只会随机二选一，方便测试。
3. 在桌上翻开实体牌，按说明书处理。参加本次表决的人在各自设备上暗选，揭晓前可以改选。最后一人提交后，所有人的选择同时公开。
4. 房主手动增减各人的总分，调整下次参与名单，再发起下一次表决。分数全桌可见。已揭晓时调整名单会保留本次结果，表决进行中调整会立即生效。始终保留至少一位参与者。

房主可随时重新发起表决。上一次的选择会清空，分数保留。**返回大厅会清空分数**，请先记下需要保存的结果。

断线后可用原浏览器恢复座位。40 秒无响应会显示离线，房主离线达 90 秒且有其他真人在线时会自动转交。主动离席会释放本人的座位，其他成员的分数保留。最后一位真人离开或全房连续 2 小时无人活跃时，房间会被清理。

## 本地运行

需要 Node.js 22 或更高版本。服务端和测试使用 Node.js 内置模块，无需安装依赖。

```sh
git clone https://github.com/Amorkriz/incan-gold-table.git
cd incan-gold-table
npm test
npm start
```

在浏览器打开 [http://127.0.0.1:3186/](http://127.0.0.1:3186/)。本机联调可用两个不同的浏览器配置文件分别扮演房主和访客。邀请手机加入时，请使用手机能访问的地址。

## 部署

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 监听地址。反向代理与服务在同机时保留默认值即可 |
| `PORT` | `3186` | HTTP 端口 |
| `DATA_DIR` | 留空 | 留空时房间仅保存在内存中。设置为可写的私有目录后，进程定期写入快照，重启时恢复未过期房间 |

每份数据目录只运行一个服务进程。快照包含昵称、选择、分数和会话令牌的哈希值，应放在站点公开目录以外。建议使用 HTTPS，避免将请求的认证头写入日志。健康检查路径为 `/healthz`。

下面的 Nginx 示例将服务挂在 `/incan-gold/`。保留 `proxy_pass` 末尾的斜杠，让上游收到去掉前缀的路径。房间更新采用最长 15 秒的长轮询。

```nginx
location = /incan-gold {
    return 308 /incan-gold/$is_args$args;
}

location /incan-gold/ {
    proxy_pass http://127.0.0.1:3186/;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 35s;
    proxy_buffering off;
}
```

## 许可与致谢

项目代码采用 [MIT 许可证](LICENSE)。封面为本项目使用 AI 生成的原创图像，头像为原创 SVG。第三方资源保留各自的许可证。

- [public/vendor/qr.mjs](public/vendor/qr.mjs) 来自 [qrcode-generator 2.0.4](https://www.npmjs.com/package/qrcode-generator/v/2.0.4)，© 2009 Kazuhiko Arase，MIT 许可证。
- [public/vendor/title.woff2](public/vendor/title.woff2) 是 Ma Shan Zheng 字体的子集，适用 [SIL Open Font License 1.1](public/vendor/OFL.txt)。

本项目与原桌游作者和发行商没有隶属关系，也未获得其官方背书。
