# remark-discord

[![npm version](https://img.shields.io/npm/v/remark-discord)](https://www.npmjs.com/package/remark-discord)
[![Total npm downloads](https://img.shields.io/npm/dt/remark-discord)](https://www.npmjs.com/package/remark-discord)

Parse Discord-flavored Markdown with remark. Render mentions, emoji, timestamps, slash commands, and spoilers in HTML with rehype.

## Install with npm

```sh
npm install remark-discord unified remark-parse
```

If you already have HTML, [use rehype](#render-existing-html-with-rehype). Both plugins work offline. Use [discord.js](#render-messages-with-discordjs) to look up names in your bot's cache.

## Copy for agent

```text
Install and use remark-discord to render Discord messages as HTML or Markdown in this project. See the [README](https://github.com/yannickgloster/remark-discord/blob/main/README.md) and the [usage guide](https://github.com/yannickgloster/remark-discord/blob/main/USAGE.md).
```

## Supported syntax

`remarkDiscord` covers all the formatting categories in [Discord's Markdown guide](https://support.discord.com/hc/en-us/articles/210298617) and [message formatting reference](https://docs.discord.com/developers/reference#message-formatting).

| Feature | Discord syntax |
| --- | --- |
| Bold, italics, underline, and strikethrough | `**bold**`, `*italic*`, `_italic_`, `__underline__`, `~~deleted~~` |
| Combined formatting | `***bold italic***`, `__***underlined bold italic***__` |
| Inline and multi-paragraph spoilers | `\|\|the final score\|\|` |
| Headings and subtext | `# Title`, `## Section`, `### Topic`, `-# Note` |
| Bulleted, numbered, and nested lists | `- Item`, `* Item`, `1. Item` and indented items |
| Quotes and line breaks | `> One line`, `>>> Rest of the message` and ordinary newlines |
| Inline code and fenced code blocks | `` `code` `` or triple backticks with an optional language |
| Masked links and automatic links | `[Rules](https://example.org)`, `https://example.org` |
| User, role, channel, and game profile mentions | `<@42>`, `<@!42>`, `<@&7>`, `<#9>`, `<@$3>` |
| Broadcast mentions and placeholders | `@everyone`, `@here`, `@member`, `@role` |
| Unicode, custom, and animated emoji | 👩🏽‍💻, `<:wave:42>`, `<a:party:42>` |
| Timestamps | `<t:1700000000>` or `<t:1700000000:R>`. Use `t`, `T`, `d`, `D`, `f`, `F`, `s`, `S`, or `R` |
| Slash commands, groups, and subcommands | `</help:42>`, `</team join:42>`, `</team roster add:42>` |
| Server navigation and linked roles | `<42:guide>`, `<42:browse>`, `<42:customize>`, `<42:linked-roles>`, `<42:linked-roles:7>` |

## Usage

### Parse a message with remark

A mention stores the user's ID as a string. You can read it without calling Discord.

```js
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkDiscord from "remark-discord";

const parser = unified().use(remarkParse).use(remarkDiscord);
const tree = parser.parse("Ask <@42> about ||the final score||");

const mention = tree.children[0].children[1];
console.log(mention.kind, mention.id); // user 42
```

### Render existing HTML with rehype

In HTML, write `&lt;@42&gt;` so the parser treats the mention as text. `rehypeDiscord` leaves links, code blocks, and ordinary Markdown alone.

```sh
npm install remark-discord unified rehype-parse rehype-stringify
```

```js
import { unified } from "unified";
import rehypeParse from "rehype-parse";
import rehypeStringify from "rehype-stringify";
import { rehypeDiscord } from "remark-discord";

const html = unified()
  .use(rehypeParse, { fragment: true })
  .use(rehypeDiscord, {
    resolver: { user: ({ id }) => id === "42" ? "@Alex" : null },
  })
  .use(rehypeStringify);

const result = await html.process("<p>Ask &lt;@42&gt; about ||the score||</p>");
console.log(String(result));
// <p>Ask <span class="discord-user">@Alex</span> about <span class="discord-spoiler">[spoiler]</span></p>
```

### Render messages with discord.js

Call `await renderMessage(message)` in your bot's `messageCreate` handler. The function reads `message.content` and looks up names, role colors, and emoji in the [discord.js cache](https://discord.js.org/docs/packages/discord.js/main/MessageMentions:Class). It makes no extra API calls.

For example, if Alex goes by Ace on the server, `<@42>` becomes `@Ace`. If the member isn't cached, the example falls back to the username.

```sh
npm install remark-discord unified remark-parse remark-rehype rehype-stringify discord.js@14
```

```js
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import remarkDiscord, { discordRemarkRehypeHandlers } from "remark-discord";

/** @param {import("discord.js").Message} message */
export async function renderMessage(message) {
  const { guild, mentions } = message;
  const renderer = unified()
    .use(remarkParse)
    .use(remarkDiscord, {
      resolver: {
        user({ id }) {
          const name = mentions.members?.get(id)?.displayName
            ?? mentions.users.get(id)?.username;
          return name && `@${name}`;
        },
        role({ id }) {
          const role = mentions.roles.get(id);
          if (!role) return null;
          return {
            name: `@${role.name}`,
            color: role.colors.primaryColor ? role.hexColor : undefined,
          };
        },
        channel({ id }) {
          const name = guild?.channels.cache.get(id)?.name;
          return name && `#${name}`;
        },
        emoji: ({ id }) => guild?.emojis.cache.get(id)?.imageURL(),
      },
    })
    .use(remarkRehype, { handlers: discordRemarkRehypeHandlers })
    .use(rehypeStringify);

  return String(await renderer.process(message.content));
}
```

Here's the HTML for `Ask <@42> in <#7> about ||the score||` when channel 7 is `#general`.

```html
<p>Ask <span class="discord-user">@Ace</span> in <span class="discord-channel">#general</span> about <span class="discord-spoiler">[spoiler]</span></p>
```

The handlers replace the score with `[spoiler]`. You can [change how spoilers render](https://github.com/yannickgloster/remark-discord/blob/main/USAGE.md#spoilers) or show role colors with `.discord-role { color: var(--role-color, inherit); }`.

[Usage guide](https://github.com/yannickgloster/remark-discord/blob/main/USAGE.md) · [Releases](https://github.com/yannickgloster/remark-discord/releases)
