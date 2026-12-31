# remark-discord

Parse Discord message syntax in [remark](https://github.com/remarkjs/remark).
The plugin extends the Markdown parser and produces typed mdast nodes.
It works without React, a bot token, or a connection to Discord.

## Install

```sh
npm install remark-discord unified remark-parse
```

## Parse a message

```js
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkDiscord from "remark-discord";

const parser = unified().use(remarkParse).use(remarkDiscord);
const tree = parser.parse("Ask <@42> about ||the **final** score||");
const mention = tree.children[0].children[1];
console.log(mention.type, mention.token); // discordMention <@42>
```

This ESM package exports the plugin as both the default and `remarkDiscord`.
TypeScript users can import the `DiscordNode` type. Use the plugin with
`remark-parse` 11 and `unified` 11 before parsing the input.

## Syntax

Each Discord node has a `type`, a string `token` and inline `children`.

| Input | Node type | Token |
| --- | --- | --- |
| `<@42>`, `<@!42>`, `<@&42>`, `<#42>` | `discordMention` | Original text |
| `@everyone`, `@here`, `@member`, `@role` | `discordMention` | Original text |
| `<t:1700000000:R>` | `discordTimestamp` | Original text |
| `<:wave:42>`, `<a:wave:42>` | `discordEmoji` | Original text |
| `</team roster add:42>` | `discordCommand` | `/team roster add` |
| `\|\|secret\|\|` | `discordSpoiler` | `spoiler` |
| `-# note` at the start of a line | `discordSubtext` inside a paragraph | `subtext` |

The parser treats raw HTML as text and changes level-one headings to level two.
Double underscores produce a strong node with an `ins` HTML tag. Double
asterisks keep their usual meaning. Code spans and code blocks stay literal.

## Render HTML

Install `remark-rehype` and `rehype-stringify` to extend the parser above.

```js
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";

const html = parser().use(remarkRehype).use(rehypeStringify);
console.log(String(html.processSync("__Read__ ||the result||")));
// <p><ins>Read</ins> <span title="spoiler">the result</span></p>
```

**Spoilers are visible by default.** To omit their contents entirely, pass a
custom handler to `remark-rehype` when creating the HTML processor.

```js
const preview = parser()
  .use(remarkRehype, {
    handlers: {
      discordSpoiler() {
        return { type: "text", value: "[spoiler]" };
      }
    }
  })
  .use(rehypeStringify);
```

By default, Discord nodes render as spans with the token in the title attribute.
Use handlers to resolve mentions, format timestamps, or display custom emoji.
Apply your own sanitization and URL policy before displaying untrusted HTML.

## License

[MIT](./LICENSE)
