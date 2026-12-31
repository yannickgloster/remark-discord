# remark-discord

[remark-discord](https://www.npmjs.com/package/remark-discord) is a [remark](https://github.com/remarkjs/remark) plugin for parsing Discord messages. It runs locally without a bot token or a connection to Discord.

- Pick out user, role, and channel mentions, custom emoji, timestamps, and slash commands.
- Parse spoilers and subtext with Markdown formatting inside them.
- Treat `__underline__` as underline and `**bold**` as bold.
- Leave code blocks, inline code, and escaped characters alone.

## Usage

Install from npm or [download the latest release](https://github.com/yannickgloster/remark-discord/releases/latest).

```sh
npm install remark-discord unified remark-parse
```

```js
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkDiscord from "remark-discord";

const parser = unified().use(remarkParse).use(remarkDiscord);
const tree = parser.parse("Ask <@42> about ||the final score||");

console.log(tree.children[0].children.map(node => node.type));
// ["text", "discordMention", "text", "discordSpoiler"]
```

Spoilers are visible by default. See the [syntax and rendering guide](https://github.com/yannickgloster/remark-discord/blob/main/USAGE.md) for node types and how to hide spoiler text.
