# Chinese Union Bible Reader

Read the Simplified Chinese Union Bible offline in Obsidian. Search by phrase or reference, compare cross-references, and copy or insert passages into a note. The interface and Bible text are in Simplified Chinese.

这款阅读器内置简体中文和合本、TSK 和 OpenBible.info 串珠。经文按书卷解压，安装后可以离线使用。无需注册、单独下载数据库或安装其他插件。

## 开始阅读

1. 在命令面板运行「打开圣经」，也可以点侧栏的书本图标。保留当前笔记时选择「在新标签打开圣经」。
2. 点书名选择书卷，点章号跳章。打开「选择到节」后可直接定位到节。
3. 点击正文选择一节或多节，再点浮动菜单中的复制或插入。点击空白取消。插入前先在目标笔记的编辑模式放好光标。
4. 点节末交叉箭头查看串珠。同一目标只显示一次，可以按来源筛选。设置中可以分别关闭 TSK 或 OpenBible。

在搜索侧栏切换到「圣经」，输入 `罗8:3-4`、`林后7:2,4` 或 `承认 离弃`。原生搜索关闭时可以运行「圣经搜索」。阅读模式下，笔记中的 `罗马书 8:3–4` 支持预览和跳转。

## 经文和串珠

正文来自 eBible.org 简体和合本。把全角空格后接「神」的尊称显示为「上帝」。原版合节共同显示和复制，异文保留标记。专名线、补字点线、括注斜体及阅读配色可在设置中调整。经文版本与其他排印本可能存在用字、节号及标点差异。公开版提供节级串珠。

## 本地导入

「设置 → Chinese Union Bible Reader → 本地数据 → 导入」接受 UTF-8 JSON 文件，最大 24 MB。键为完整简体书名、一个空格及章和节号。使用单节，合节不接受单独覆盖。下例仅增加串珠。

```json
{
  "refs": {
    "创世记 1:1": ["约翰福音 1:1", "诗篇 33:6"]
  }
}
```

也可以在同一个对象中添加 `verses`，用相同格式的经节键映射到自有经文字符串。自定义经文以纯文本显示。导入会整体替换上一次导入的资料，请保留原文件。重新启用插件后生效，串珠还需勾选「本地串珠」。仅导入你有权使用的内容。

## Privacy and storage

The Copy action writes selected passages to the clipboard. The plugin never reads the system clipboard. The plugin makes no automatic network requests and sends no analytics. It stores reading position, search history and display preferences locally. Imported JSON is saved in the plugin's vault configuration as `data.json`, which your vault sync service may sync. Importing replaces previous imports. Restore built-in data in settings to remove imported content. Inserting a passage edits the selected note. External attribution links open only on request.

## Installation and build

For manual installation, download **main.js**, **manifest.json** and **styles.css** from the same [release](https://github.com/Ichthuslamb/chinese-union-reader/releases). Put all three in `.obsidian/plugins/chinese-union-reader/` inside your vault and enable the plugin. Use a recent Obsidian version with the browser DecompressionStream API.

Build using Python 3.9+ and test with Node.js 22 or newer. Install the pinned build-only compression dependency with npm ci. The installed plugin works offline.

```sh
npm ci --ignore-scripts
npm run build
npm test
```

The build writes the three release files to `dist/` and mirrors main.js at the repository root for verification. Source archives and attribution are documented in [NOTICE.md](NOTICE.md). The build compresses each book separately and embeds the resulting data in main.js. The JavaScript source is in [reader.js](reader.js).

Code copyright © 2026 Ichthuslamb. Licensed under [GPL-3.0-only](LICENSE). Data has separate terms. Developed with AI assistance.
