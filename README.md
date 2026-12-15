# 印加宝藏 · 五轮探险

[中文游玩](https://cogniflux.me/incan-gold/?lang=zh) · [Play in English](https://cogniflux.me/incan-gold/?lang=en) · [游戏引擎](game.mjs) · [规则测试](tests/game.test.mjs) · [原创美术](docs/ART.md)

The game supports English and Chinese. Use the language switch in the lobby or at the table. Each player can choose a language independently. Shared links use `?lang=en` or `?lang=zh`.

《Incan Gold》2024 基本版的非官方中英双语网页版，支持手机和电脑。3–8 人同桌，服务端负责洗牌、翻牌、分配宝石、判定灾难和五轮结算。无需实体牌，也不用下载客户端。

![手机和电脑共享同一副牌，图为电脑端对局](docs/expedition.jpg)

## 开始探险

- **和朋友一起玩**　输入昵称创建房间，分享二维码、邀请链接或四位房间号。全员就绪后房主开始探险。房间号仅适合在熟人之间分享。
- **单人试玩**　直接和两名电脑玩家开局。多人房间也能添加电脑补位。电脑只参考公开的牌面和自己的随身宝石。
- **看牌和查分**　点当前牌可放大。点「路径」查看本轮翻牌和余数。点「牌组」查看五轮神器和已移除的灾难。点自己的帐篷栏可查看保存的宝石、神器和逐轮收获。
- **声音和动画**　右上角的喇叭可以静音。点旁边的「?」可单独开关「牌桌动效」。浏览器会记住两项设置，也会遵循系统的「减少动态效果」偏好。首次点击后才会播放声音。

## 五轮基本版

| 类别 | 数量 | 牌面 |
| --- | ---: | --- |
| 宝藏 | 15 | 1、2、3、4、5、5、7、7、9、11、11、13、14、15、17 |
| 灾难 | 15 | 毒蛇、美洲豹、落石、蝙蝠、蜘蛛各 3 张 |
| 神器 | 5 | 按轮次加入 5、7、8、10、12 分神器 |

规则依据 [2024 英文说明书](https://drive.google.com/file/d/1g9iStN6y5m0VZFrQFYN3a2RFztps4W6s/view)。说明书列出了宝藏牌数量，单张面值另参考 [League of Gamemakers 的牌组分析](https://www.leagueofgamemakers.com/making-volatility-work-for-your-game-part-2/)。本项目未加入扩展规则。

1. **开始一轮**　首轮使用 15 张宝藏、15 张灾难和 5 分神器，共 31 张。其余神器每轮加入一张。每轮洗牌，逐张翻开，本轮不放回。
2. **分配宝藏**　仍在探险的队员平分新宝藏，余数留在原牌上。神器暂留在路上。第一次遇到某种灾难只是警告，再次遇到同种灾难就立刻结束本轮。
3. **同步暗选**　每翻一张牌且未发生灾难，仍在探险的人都要选择继续或撤退。全员选好前可以修改，最后一人提交时同步公开。
4. **安全撤退**　撤退者存好随身宝石，并平分沿途所有余数之和，剩余部分留给后面的人。只有一人撤退时，还能带走所有已翻出的未领取神器。撤退后要等下一轮才能再出发。
5. **结束一轮**　全员回营或出现灾难时结束。遇灾者只损失本轮未存好的宝石。移除触发灾难的第二张同类牌，收回路上宝石，移除已翻出但无人领取的神器。未翻出的神器保留。
6. **终局**　五轮后公开帐篷宝石，加上带回的神器分。总分最高者胜，同分时神器数量多者优先，仍相同便共同获胜。

## 在线对局

- 使用 Node.js `crypto.randomInt` 做 Fisher–Yates 洗牌。未发出的顺序仅保存在服务端。亮牌前只返回本人的暗选，终局前只返回本人的帐篷存量和总分，神器始终公开。
- 服务端在亮牌约 3.5 秒后翻下一张，轮末展示约 7 秒后进入下一轮。房主可以跳过展示时间。对局中不提供手动改分、换牌或重选整轮的操作。
- 刷新页面可在原浏览器重连。40 秒无响应显示离线。有人在线时，离线满 90 秒的队员由电脑临时代选，离线房主的管理权会转交。主动离席后，该座位由电脑代玩至本局结束。
- 最后一名真人离开，或整桌连续 2 小时无人活跃时，房间自动清理。早期版本的助手房间保持兼容，房主也可在大厅切换到新版牌组。


## 本地运行

需要 Node.js 22 或更高版本。服务端和测试使用 Node.js 内置模块，无需安装依赖。

```sh
git clone https://github.com/Amorkriz/incan-gold-table.git
cd incan-gold-table
npm test
npm start
```

在浏览器打开 [http://127.0.0.1:3186/](http://127.0.0.1:3186/)。本机联调可以开两个浏览器并添加一名电脑玩家。邀请手机加入时，请使用手机能访问的地址。

## 部署

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 监听地址。反向代理与服务在同机时保留默认值即可 |
| `PORT` | `3186` | HTTP 端口 |
| `DATA_DIR` | 留空 | 留空时房间仅保存在内存中。设置为可写的私有目录后，进程定期写入快照，重启时恢复未过期房间 |

每份数据目录只运行一个服务进程。快照包含昵称、选择、分数、牌组、发牌顺序和会话令牌的哈希值，应放在站点公开目录以外。建议使用 HTTPS，避免将请求的认证头写入日志。健康检查路径为 `/healthz`。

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

项目代码采用 [MIT 许可证](LICENSE)。封面为本项目使用 AI 生成的原创图像，头像、牌背和卡牌插图均为原创 SVG。原桌游由 Alan R. Moon 和 Bruno Faidutti 设计。代码许可不涵盖原作名称、出版物和原作美术，仓库没有附带说明书或原版卡图。第三方资源保留各自的许可证。

- [public/vendor/qr.mjs](public/vendor/qr.mjs) 来自 [qrcode-generator 2.0.4](https://www.npmjs.com/package/qrcode-generator/v/2.0.4)，© 2009 Kazuhiko Arase，MIT 许可证。
- [public/vendor/title.woff2](public/vendor/title.woff2) 是 Ma Shan Zheng 字体的子集，适用 [SIL Open Font License 1.1](public/vendor/OFL.txt)。

本项目与原桌游作者和发行商没有隶属关系，也未获得其官方背书。
