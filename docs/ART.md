# 美术记录

首页的 [安第斯山谷背景](../public/andes.webp) 使用内置 ImageGen 生成，转为 WebP。角色头像、太阳图标、纹样与界面图形均使用独立的 SVG 路径绘制。标题字体的授权文本见 [OFL](../public/vendor/OFL.txt)。

## 背景生成提示词

Create one original full bleed landscape illustration in extra wide 16:9 format for the menu backdrop of an expedition party game, edge to edge NO typography, no borders, no HUD or interface. An enchanting high Andean cloud forest at sunrise. Art directed high-end 2D hand painted animation background, defined charming shapes, gouache and precise richly textured brushwork, atmospheric sense of scale, a striking appealing travel poster composition. Wide shot. LEFT third focus at x30% y50%: a spectacular ancient green terraced Andean mountaintop citadel, iconic dry stone stairways and little ruined archways, against layers of sharply jagged teal blue mountain peaks rising above ribbons of sunlit ivory mist. The sunlit citadel and ancient terraces, sunbeams breaking through peach and golden clouds. Rich jade and petrol shadows, with warm sun catching gold grass and a string of tiny vermilion expedition flags on the terraces. Bottom LEFT foreground on a rocky outlook: one charming small white shaggy pack alpaca with a tiny bright woven red patterned blanket looking away at the view, in three quarter profile, perched by a stony trail, flanked by jade green tropical leaves and saturated orange bromeliad blossoms. Legs clearly visible. This animal is a secondary accent and should be entirely in the left third. No human characters. Rounded overhanging dark leaves in corners. Leave upper left-center sky open and pearlescent. Right 40% of the image is quieter blue mist and distant mountain ridges with soft lighting, to be overlaid later with an interface. Stunning depth, clear contrast, bright adventurous mood. No coins, no cards, no letters, no text, no watermark, no logos. Independent original visual design.

## 探险牌

[插图目录](../public/art/) 内的 SVG 均为原创矢量路径。蓝绿色边框代表宝藏，红色代表灾难，金色代表神器。牌角保留数字或警告符号，配合中文类别，不依靠颜色区分牌型。

- 宝藏使用绿宝石图案，数字表示本次可分配的宝石总额。
- 五类灾难分别绘制了毒蛇、美洲豹、落石、蝙蝠与蜘蛛。
- 五件神器分别设计成黄金圣杯、黄金面具、太阳轮、翡翠护符与黄金王冠。这些名称用于区分插图，神器效果按分值计算。

仓库首页的图片来自本地电脑对局截图。

## 声音和动画

[19 种音效](../public/sound.js)由浏览器通过 Web Audio 本地合成，首次播放后缓存，无需下载音频文件。抽牌声模拟纸张滑过桌面，宝石用清脆的碰撞声，神器加入较长的泛音。五种灾难各有预警音，同种灾难第二次出现时改用低鼓和碎石声。暗选的两种选择使用相同的按键声，避免同桌玩家听出彼此的决定。

[牌桌动画](../public/effects.js)按[公开对局事件](../public/moments.js)触发。宝石沿弧线飞向随身栏、路径余数或帐篷，神器在独自撤退时飞入收藏。动画不控制发牌或计分，玩家不用等动画结束再操作。刷新后不会重播上一张牌。
