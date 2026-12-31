# Using remark-discord

Choose the plugin that matches your input. Both use ESM imports and share the same [resolvers](#resolve-display-values).

- **Discord message text** — Use `remarkDiscord` with remark-parse and unified. Both the default and named exports work. To render the resulting Markdown tree, use the [HTML handlers](#render-html).
- **Existing HTML** — Use the named `rehypeDiscord` export with a rehype processor. See the [standalone example](./README.md#render-existing-html-with-rehype).

## Existing HTML

`rehypeDiscord` transforms text nodes in a hast tree. It recognizes mentions, broadcast pings, custom and Unicode emoji, timestamps, slash commands, guild navigation, and spoilers. It preserves HTML structure and whitespace. It skips links, code, preformatted text, scripts, styles, and elements already marked with a `discord-*` class. It does not sanitize the surrounding HTML.

In HTML source, write `&lt;t:1700000000:R&gt;` for a timestamp. In a hand-built hast text node, use `<t:1700000000:R>` directly. The plugin pairs `||` delimiters within one parent, including across inline elements like `<strong>`. It leaves unmatched markers and block boundaries alone.

Pass `resolver`, `unicodeEmoji`, `spoilers`, `locale`, `timeZone`, and `now` directly to `.use(rehypeDiscord, options)`. The options type is `RehypeDiscordOptions`. With a resolver, use `await processor.process(html)` or `await processor.run(tree)`. Without a resolver, `processSync` and `runSync` also work. Repeated mentions share a lookup across the document.

## Render HTML

For a bot that already receives Discord messages, see [Render messages with discord.js](./README.md#render-messages-with-discordjs). The example below uses a local map so you can try it without a bot.

```sh
npm install remark-parse remark-rehype rehype-stringify
```

```js
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import remarkDiscord, { discordRemarkRehypeHandlers } from "remark-discord";

const members = new Map([["42", "Alex"]]);
const processor = unified()
  .use(remarkParse)
  .use(remarkDiscord, {
    resolver: {
      user: async ({ id }) => members.get(id),
      role: ({ id }) => id === "7" ? { name: "Captain", color: "#359acd" } : null,
    },
  })
  .use(remarkRehype, { handlers: discordRemarkRehypeHandlers })
  .use(rehypeStringify);

console.log(String(await processor.process("<@42> won ||3–2||")));
// <p><span class="discord-user">Alex</span> won <span class="discord-spoiler">[spoiler]</span></p>
```

**Spoiler visibility depends on the renderer.** The supplied handlers replace recognized spoilers with `[spoiler]`. Without them, remark-rehype renders the text inside ordinary spans or divs. The original tree always contains the contents. Unpaired delimiters stay literal.

To change the defaults, use the result of `createDiscordHandlers` in place of `discordRemarkRehypeHandlers`.

```js
import { createDiscordHandlers } from "remark-discord";

const handlers = createDiscordHandlers({
  locale: "en-GB",
  timeZone: "Europe/Dublin",
  spoilers: "hidden",
});
```

- `redact` omits the contents from HTML. `hidden` includes them with the HTML hidden attribute for your own reveal control. `visible` shows the contents.
- The handlers format all nine timestamp styles with Intl. Pass a fixed `now` Date for repeatable relative times. Relative months and years use 30 and 365 days. To format a node yourself, call `formatDiscordTimestamp(node, options)`.
- The handlers allow HTTP and HTTPS images and links, plus mailto links. Raw HTML parses as text. Apply your own sanitization and remote image policy for untrusted messages.
- Override individual handlers by spreading the handler object and replacing the key for a node type.

## Resolve display values

All resolver methods are optional. Each receives the parsed node and may return a value or a promise. Return `null` or `undefined` for the fallback. Rejected lookups reject processing.

| Method | Return value | Handler fallback |
| --- | --- | --- |
| `user`, `channel`, `game` | Display string | `unknown-user`, `unknown-channel`, `unknown-game` |
| `role` | String or `{ name, color? }` | `unknown-role` |
| `emoji` | Absolute image URL | `:name:` |
| `unicodeEmoji` | Absolute image URL | Original characters |
| `timestamp` | Formatted string | Localized time |

The parser performs no lookups in `parse()`. With a resolver, use `await processor.run(processor.parse(message))` for the resolved tree before adding HTML plugins, or `await processor.process(message)` with a compiler. Repeated lookups share one promise per message, keyed by mention kind and ID or by emoji or timestamp token. Without a resolver, synchronous processing works.

The handlers add classes such as `discord-user`, `discord-channel`, `discord-role`, `discord-emoji`, `discord-timestamp`, and `discord-spoiler`. Role colors accept three or six hex digits after `#` and set the CSS property `--role-color`. Guild navigation labels carry `data-guild-id`, `data-navigation`, and an optional `data-role-id` for your app to handle.

## Syntax tree

Import the types `DiscordNode`, `DiscordAtom`, `DiscordOptions`, `DiscordResolver`, and `DiscordRenderOptions` from `remark-discord`. IDs are strings. Each Discord node has `type`, `token`, and `children`.

| Input | Node | Fields |
| --- | --- | --- |
| `<@42>`, `<@!42>`, `<@&7>`, `<#1>`, `<@$9>` | `discordMention` | `kind` (user, role, channel, game), `id` |
| `@everyone`, `@here`, `@member`, `@role` | `discordMention` | `kind` (everyone, here, member, rolePlaceholder) |
| `<:wave:42>`, `<a:wave:42>` | `discordEmoji` | `name`, `id`, `animated` |
| 👩🏽‍💻 | `discordUnicodeEmoji` | `name` holds the complete sequence |
| `<t:-1:R>` | `discordTimestamp` | `timestamp` in seconds, `date`, `format` (t, T, d, D, f, F, s, S, R). Defaults to f |
| `</team roster add:42>` | `discordCommand` | `id`, `name`, `fullName`, optional `subcommandGroup` and `subcommand`. The token is `/team roster add` |
| `<42:guide>`, `<42:linked-roles:7>` | `discordGuildNavigation` | Guild `id`, `navigation` (guide, browse, customize, linked-roles), optional `roleId` |
| `\|\|secret\|\|` | `discordSpoiler` | Inline children |
| Paired fences in separate paragraphs | `discordSpoilerBlock` | Block children |
| `-# note` | `discordSubtext` | Inline children inside a paragraph |

Single-line quotes start with `> `. Consecutive quoted lines stay together. `>>> ` quotes the rest of the message. Use one to three hashes followed by a space for headings. Underlines use strong nodes with `data.hName` set to `ins`. Code spans and fenced code keep their contents literal.

Spoiler markers pair within the same inline parent or across sibling paragraphs. Markers in different list items or crossing unrelated formatting boundaries may stay literal. The parser uses CommonMark for other constructs, so edge cases can differ from Discord clients.

## Parser options

Pass these options to `.use(remarkDiscord, options)`.

| Option | Default | Effect |
| --- | --- | --- |
| `mode` | `"extended"` | Enables masked links. `"normal"` leaves the label syntax literal. Bare URLs can still become links. |
| `autolinks` | `true` | Link bare URLs and email addresses |
| `breaks` | `true` | Convert soft line endings to breaks |
| `strikethrough` | `true` | Parse double tildes |
| `unicodeEmoji` | `true` | Split Unicode emoji into individual nodes |
| `resolver` | Omitted | Resolve display values asynchronously |

Other remark plugins can enable similar features independently. Setext headings and hash levels four through six are treated as message text. If your page reserves h1, adjust heading depths in a separate transform. Custom spoiler renderers should handle both spoiler node types.

## Optional Git links

Import `rehypeGitLinks` and add `.use(rehypeGitLinks)` after remark-rehype and before rehype-stringify. It shortens bare repository, commit, comparison, issue, pull request, file, and directory URLs on GitHub, GitLab, Codeberg, Bitbucket, and hosts like `git.example.org`. Custom labels and destinations stay intact. Style the resulting `git-link`, `git-repo`, `git-number`, `git-file`, and `git-ref` classes.

## Development

Run `npm ci` and `npm test` to build the package, check the public TypeScript API, and run the parser and rendering tests.
