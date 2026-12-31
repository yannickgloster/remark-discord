# remark-discord

[remark-discord](https://www.npmjs.com/package/remark-discord) parses Discord messages into a [remark](https://github.com/remarkjs/remark) syntax tree. It runs locally without a bot token or a connection to Discord.

- Read IDs, command paths, emoji names, and timestamp styles directly from typed nodes.
- Parse multiline quotes, spoilers, subtext, underlines, strikethrough, and bare links.
- Resolve names, role colors, and emoji images with your own data.
- Render HTML with optional rehype handlers that redact spoilers by default.

## Usage

This branch contains the v2 preview. For the published v1 API, see the [v1 guide](https://github.com/yannickgloster/remark-discord/tree/v1.0.0).

```sh
npm install github:yannickgloster/remark-discord#main unified remark-parse
```

```js
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkDiscord from "remark-discord";

const parser = unified().use(remarkParse).use(remarkDiscord);
const tree = parser.parse("Ask <@42> about ||the final score||");

const mention = tree.children[0].children[1];
console.log(mention.kind, mention.id); // user 42
```

See the [usage guide](https://github.com/yannickgloster/remark-discord/blob/main/USAGE.md) for HTML rendering, resolvers, parser options, and migration from v1.
