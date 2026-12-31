# Using remark-discord

Use [`remarkDiscord`](./README.md#parse-a-message-with-remark) for raw messages and [`rehypeDiscord`](./README.md#render-existing-html-with-rehype) for existing HTML. Both plugins use the same [resolvers](#resolve-display-values). The examples use ESM imports.

## Render HTML

This example looks up a user in a local map. If you have a bot, you can [read names from discord.js](./README.md#render-messages-with-discordjs) instead.

```sh
npm install remark-discord unified remark-parse remark-rehype rehype-stringify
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
    },
  })
  .use(remarkRehype, { handlers: discordRemarkRehypeHandlers })
  .use(rehypeStringify);

console.log(String(await processor.process("<@42> won ||3–2||")));
// <p><span class="discord-user">Alex</span> won <span class="discord-spoiler">[spoiler]</span></p>
```

## Resolve display values

Each resolver receives a parsed node. Return a value or a promise. If you omit a resolver or return `null` or `undefined`, the renderer uses the fallback below. If the lookup throws or rejects, processing fails.

| Method | Return value | Handler fallback |
| --- | --- | --- |
| `user`, `channel`, `game` | Display string | `unknown-user`, `unknown-channel`, `unknown-game` |
| `role` | String or `{ name, color? }` | `unknown-role` |
| `emoji` | Absolute image URL | `:name:` |
| `unicodeEmoji` | Absolute image URL | Original characters |
| `timestamp` | Formatted string | Localized time |

`parse()` reads the message without running resolvers. For a resolved Markdown tree, call `await parser.run(parser.parse(message))` before adding HTML plugins. For HTML output, call `await processor.process(message)` as in the example above.

If a message mentions the same user five times, the plugin looks up that user once. It caches mentions by kind and ID, and emoji and timestamps by their original text. The cache lasts for one message or HTML document.

## Spoilers

`rehypeDiscord` and `discordRemarkRehypeHandlers` redact spoilers by default. **If you use remark-rehype without the handlers, the spoiler text stays visible.** The Markdown tree always contains the original content.

| `spoilers` option | HTML output |
| --- | --- |
| `"redact"` (default) | Only the label `[spoiler]` |
| `"hidden"` | The contents with the `hidden` attribute. Your app can reveal them. |
| `"visible"` | The contents in plain view |

For remark-rehype, pass custom handlers to `.use(remarkRehype, { handlers })`.

```js
import { createDiscordHandlers } from "remark-discord";

const handlers = createDiscordHandlers({
  spoilers: "hidden",
  locale: "en-GB",
  timeZone: "Europe/Dublin",
});
```

For existing HTML, pass those options directly to `.use(rehypeDiscord, options)`.

In Markdown, `||` markers can enclose inline text or several paragraphs. Markers in different list items or across formatting boundaries can stay literal. If you write your own handlers, cover both `discordSpoiler` and `discordSpoilerBlock`.

## Timestamps and styling

The renderer uses `Intl` for all nine timestamp styles. For repeatable relative times, pass a fixed `Date` as `now`. Relative months count as 30 days and years as 365 days. Call `formatDiscordTimestamp(node, options)` to format a timestamp yourself.

Use `.discord-user`, `.discord-channel`, `.discord-role`, `.discord-emoji`, `.discord-timestamp`, and `.discord-spoiler` in your stylesheet. A role color such as `#369` or `#336699` sets the CSS variable `--role-color`.

Server navigation labels expose `data-guild-id`, `data-navigation`, and, for a specific linked role, `data-role-id`.

## Existing HTML

In HTML source, write `&lt;t:1700000000:R&gt;`. In a hast text node, use `<t:1700000000:R>` directly.

`rehypeDiscord` handles mentions, emoji, timestamps, slash commands, server navigation, and spoilers. Spoiler markers can surround inline elements such as `<strong>` if both markers have the same parent. They cannot cross block elements.

The plugin preserves whitespace and skips links, code, preformatted text, scripts, styles, and elements with a `discord-*` class. It leaves the surrounding HTML unsanitized. Sanitize untrusted input before displaying it.

Pass `resolver`, `unicodeEmoji`, `spoilers`, `locale`, `timeZone`, and `now` in `RehypeDiscordOptions`. Use `await processor.process(html)` or `await processor.run(tree)` with a resolver. Without one, you can use `processSync` or `runSync`.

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

Other remark plugins may still enable these features. A space after `#`, `##`, or `###` starts a heading. The parser leaves Setext headings and levels four through six as text. Each `> ` quotes one line. A single `>>> ` quotes the rest of the message.

Raw HTML in a Discord message stays literal. The supplied handlers allow HTTP and HTTPS links and images, plus mailto links. Apply your own rules for remote images.

## Syntax tree

Import `DiscordNode`, `DiscordAtom`, `DiscordOptions`, `DiscordResolver`, `DiscordRenderOptions`, and `RehypeDiscordOptions` as types from `remark-discord`. Each Discord node has `type`, `token`, and `children`. IDs are strings.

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

Underlines use a `strong` node with `data.hName` set to `ins`. Code spans and fenced blocks keep their contents literal.

## Shorten Git links

Add `.use(rehypeGitLinks)` after remark-rehype and before rehype-stringify. For example, `https://github.com/org/repo/issues/7` displays as `org/repo#7`. The destination stays the same, and links with custom labels keep their text.

The plugin recognizes repository, commit, comparison, issue, pull request, file, and directory URLs on GitHub, GitLab, Codeberg, Bitbucket, and hosts such as `git.example.org`. The CSS classes are `git-link`, `git-repo`, `git-number`, `git-file`, and `git-ref`.

## Development

Run `npm ci` and `npm test` to build the package, check its TypeScript API, and run the tests.
