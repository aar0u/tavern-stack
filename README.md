# tavern-stack

两部分：

- 仓库根目录：Tavern Stack，一个 SillyTavern 扩展（`manifest.json`、`index.js`、`rules.js`、`style.css`）。
- `stack/`：SillyTavern 加 LLM 网关的 Docker 部署、seed、聊天工具，见 `stack/README.md`。

## Tavern Stack 扩展

只用酒馆官方的扩展接口（`SillyTavern.getContext()`），不依赖酒馆助手。

- 规则（`rules.js`）：解决不同作者的卡在同一套预设下出的通用问题，不用改卡、预设或 MVU 设置。每条规则看当前角色绑定的世界书要求什么，不看卡名；需要时在生成前用 `setExtensionPrompt` 加一条提示词，不需要时什么都不加。加规则就是往 `RULES` 里加一项（名称、适用条件、提示词），面板上自动多一个开关。只想给某一张卡加提示词时，用酒馆自带的角色作者注释。群聊没有「当前角色」，规则不生效。
  - 变量更新不漏写：长预设下，模型经常漏掉卡要求的 `<UpdateVariable>`，变量就停住不动。世界书里有启用的 `[mvu_update]` 条目，或启用的条目里写了 `<UpdateVariable>`，就要求回复末尾必须有且只有一个更新块。MVU 用「额外模型解析」时由第二次请求写变量，这条自动停用；卡的 `[config_override]` 优先于 MVU 的全局设置，和 MVU 自己的判断一致。
- 变量结构补注册（`schema.js`）：没有注册变量结构时，MVU 会丢掉所有新增的条目（人物、物品），而且不报错。有的卡注册脚本等不到 MVU 加载完就放弃了。MVU 就绪 3 秒后还没有结构，就把卡里用 `registerMvuSchema` 的脚本重跑一次；已经注册好的卡不动。
- 悬浮按钮：可拖动，位置会记住；点一下打开面板，再点关闭。面板贴着按钮，所有东西直接摆出来：写（代写候选）；画（此刻、POV、NPC、输入框；没有生图的部署里没有这一组）；规则（每条一个开关，并标出当前卡用不用得到）。扩展列表里的「Tavern Stack 悬浮按钮」可以关掉或找回按钮。
- 没有斜杠命令：代写、画图的逻辑在 `story.js`，`actions.js` 把它接上页面，按钮直接调用。画图是把完整的 `/sd …` 放进输入框，改完回车才出图；「输入框」按钮画输入框里写的名字、描述或场景，写 `me`、`face`、`bg` 分别是我、特写、景。朗读（Edge TTS）也读 `story.js` 挑出的故事部分。`Alt+/` 等键盘快捷键在 `stack/seed/scripts/page.js`，`Alt+/` 调用扩展的「代写候选」。
- 代写候选卡：点「代写候选」后，最新一条角色回复下面（在聊天流里，不是悬浮窗）出现一张卡，按最新剧情写 4 种做法不同的下一步；输入框里已有字时，那些字是草稿，4 条是它的 4 种写法；人称跟着最新剧情对玩家的称呼走（写名字就第三人称），不默认用「我」；点一条候选，放进输入框：输入框空着就直接放，已经有字就接在后面另起一行，不覆盖，也不发送。「填入整段」把 4 条都放进去，「重新生成」换一批。换了 swipe、改了回复、来了新消息，旧候选就作废。每点一次生成就是一次请求。

## 安装

在 ST 的扩展页 Install extension，填 `https://github.com/aar0u/tavern-stack`；`stack/` 里的部署会自动装它（`stack/init.sh`）。更新在扩展页点更新。

## 检查

```
node --test rules.test.mjs suggest.test.mjs story.test.mjs
```

测的是规则、代写候选和 `story.js` 的逻辑（不含页面）；`index.js`、`actions.js`、`tail.js` 和页面要在 ST 里看。
