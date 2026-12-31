# remark-discord

Parse Discord-flavored Markdown with remark and render it with rehype, including mentions, emoji, timestamps, slash commands, and spoilers.

## Supported syntax

`remarkDiscord` parses all the formatting categories in [Discord’s Markdown guide](https://support.discord.com/hc/en-us/articles/210298617) and [message formatting reference](https://docs.discord.com/developers/reference#message-formatting).

| Feature | Discord syntax |
| --- | --- |
| Bold, italics, underline, and strikethrough | `**bold**`, `*italic*`, `_italic_`, `__underline__`, `~~deleted~~` |
| Combined formatting | `***bold italic***`, `__***underlined bold italic***__` |
| Inline and multi-paragraph spoilers | `\|\|the final score\|\|` |
| Headings and subtext | `# Title`, `## Section`, `### Topic`, `-# Note` |
| Bulleted, numbered, and nested lists | `- Item`, `* Item`, `1. Item` and indented items |
| Quotes and line breaks | `> One line`, `>>> Rest of the message` and newlines |
| Inline code and fenced code blocks | `` `code` `` and triple backticks with an optional language |
| Masked links and automatic links | `[Rules](https://example.org)`, `https://example.org` |
| User, role, channel, and game profile mentions | `<@42>`, `<@!42>`, `<@&7>`, `<#9>`, `<@$3>` |
| Broadcast mentions and placeholders | `@everyone`, `@here`, `@member`, `@role` |
| Unicode, custom, and animated emoji | 👩🏽‍💻, `<:wave:42>`, `<a:party:42>` |
| Timestamps, including all nine styles | `<t:1700000000>`, `<t:1700000000:R>` with `t`, `T`, `d`, `D`, `f`, `F`, `s`, `S`, or `R` |
| Slash commands, groups, and subcommands | `</help:42>`, `</team join:42>`, `</team roster add:42>` |
| Server navigation and linked roles | `<42:guide>`, `<42:browse>`, `<42:customize>`, `<42:linked-roles>`, `<42:linked-roles:7>` |

Use [remark](#parse-a-message-with-remark) for raw messages or [rehype](#render-existing-html-with-rehype) for inline Discord syntax in existing HTML. Both run locally without a bot token. To display usernames, role colors, and custom emoji, [connect discord.js](#render-messages-with-discordjs) or supply your own lookups.

## Install

```sh
npm install remark-discord unified
```

You can also download the [latest GitHub release](https://github.com/yannickgloster/remark-discord/releases/latest).

## Usage

### Parse a message with remark

```sh
npm install remark-parse
```

Use `parse()` to inspect mentions and other Discord markup without fetching any data.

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

Use `rehypeDiscord` directly in an HTML pipeline. Escape the angle brackets in HTML source so the HTML parser reads Discord tokens as text.

```sh
npm install rehype-parse rehype-stringify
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

The plugin leaves links, code blocks, and ordinary Markdown text alone. Use `remarkDiscord` for raw Discord messages.

### Render messages with discord.js

Pass a [discord.js](https://discord.js.org/docs/packages/discord.js/main/Message:Class) message to `renderMessage` to turn mentions into readable HTML. For example, if Alex goes by Ace on the server, `<@42>` renders as `@Ace`. If the member is missing from the cache, the resolver uses the username from the message.

```sh
npm install discord.js@14 remark-parse remark-rehype rehype-stringify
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

In your bot’s `messageCreate` handler, call `const html = await renderMessage(message)`. Use the original `message.content` so the parser can read the IDs. The example uses cached data and makes no extra Discord API requests.

With Ace and #general in the cache, `Ask <@42> in <#7> about ||the score||` renders as follows.

```html
<p>Ask <span class="discord-user">@Ace</span> in <span class="discord-channel">#general</span> about <span class="discord-spoiler">[spoiler]</span></p>
```

The handlers redact spoilers by default. To show role colors, add `.discord-role { color: var(--role-color, inherit); }` to your CSS.

See the [usage guide](https://github.com/yannickgloster/remark-discord/blob/main/USAGE.md) for async lookups, fallback labels, timestamp formatting, spoiler options, and syntax tree types.
