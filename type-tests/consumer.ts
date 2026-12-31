import parseHtml from "rehype-parse";
import { unified } from "unified";
import parse from "remark-parse";
import rehype from "remark-rehype";
import stringify from "rehype-stringify";
import discord, {
  type DiscordNode,
  type DiscordResolver,
  createDiscordHandlers,
  rehypeGitLinks,
  rehypeDiscord,
  type RehypeDiscordOptions,
  formatDiscordTimestamp,
} from "remark-discord";

const resolver: DiscordResolver = {
  user: async ({ id }) => id.toUpperCase(),
  role: ({ id }) => ({ name: id, color: "#f00" }),
  timestamp: (node) => formatDiscordTimestamp(node, { locale: "en-US" }),
  emoji: ({ id, animated }) => (animated ? id : null),
};
const parser = unified().use(parse).use(discord, { resolver });
const tree = parser.parse("<@123>");
for (const block of tree.children) {
  if (block.type === "paragraph")
    for (const node of block.children) {
      if (node.type === "discordMention" && node.kind === "user") {
        const mention: DiscordNode = node;
        const id: string = mention.id;
        console.log(id);
      }
    }
}
await parser()
  .use(rehype, { handlers: createDiscordHandlers() })
  .use(rehypeGitLinks)
  .use(stringify)
  .process("ok");

const htmlOptions: RehypeDiscordOptions = {
  resolver,
  spoilers: "redact",
  unicodeEmoji: true,
};
await unified()
  .use(parseHtml, { fragment: true })
  .use(rehypeDiscord, htmlOptions)
  .use(stringify)
  .process("<p>&lt;@42&gt;</p>");
