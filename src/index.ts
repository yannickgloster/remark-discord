import type {} from "remark-parse";
import type { Extension } from "mdast-util-from-markdown";
import { gfmStrikethrough } from "micromark-extension-gfm-strikethrough";
import { gfmStrikethroughFromMarkdown } from "mdast-util-gfm-strikethrough";
import { gfmAutolinkLiteralFromMarkdown } from "mdast-util-gfm-autolink-literal";
import type { Processor } from "unified";
import { discordSyntax } from "./micromark.js";
import { ping, span } from "./nodes.js";
import { formatText, groupSpoilers } from "./format.js";
import { resolveDiscord, type DiscordResolver } from "./resolve.js";
export type { DiscordResolver } from "./resolve.js";
export {
  createDiscordHandlers,
  discordRemarkRehypeHandlers,
  formatDiscordTimestamp,
  type DiscordRenderOptions,
} from "./render.js";
export type * from "./nodes.js";

export interface DiscordOptions {
  resolver?: DiscordResolver;
  mode?: "normal" | "extended";
  breaks?: boolean;
  autolinks?: boolean;
  strikethrough?: boolean;
  unicodeEmoji?: boolean;
}

export const discordFromMarkdown: Extension = {
  enter: {
    discordAtom(token) {
      this.enter(token.discordAtom ?? ping(this.sliceSerialize(token)), token);
    },
    discordFence(token) {
      this.enter(span("discordSpoiler", "||"), token);
    },
    discordShrug(token) {
      this.enter({ type: "text", value: this.sliceSerialize(token) }, token);
    },
    discordSubtext(token) {
      this.enter({ type: "paragraph", children: [] }, token);
      this.enter(span("discordSubtext", "subtext"), token);
    },
  },
  exit: {
    discordAtom(token) {
      this.exit(token);
    },
    discordFence(token) {
      this.exit(token);
    },
    discordShrug(token) {
      this.exit(token);
    },
    discordSubtext(token) {
      this.exit(token);
      this.exit(token);
    },
    strongSequence(token) {
      const node = this.stack.at(-1);
      if (node?.type === "strong" && this.sliceSerialize(token) === "__")
        node.data = { ...node.data, hName: "ins" };
    },
  },
  transforms: [groupSpoilers],
};

export function remarkDiscord(this: Processor, options: DiscordOptions = {}) {
  const data = this.data();
  const syntax = (data.micromarkExtensions ??= []);
  const mdast = (data.fromMarkdownExtensions ??= []);
  if (options.strikethrough !== false) {
    syntax.push(gfmStrikethrough({ singleTilde: false }));
    mdast.push(gfmStrikethroughFromMarkdown());
  }
  syntax.push(discordSyntax(options.mode === "normal"));
  mdast.push(discordFromMarkdown);
  // Linkify after grouping so adjacent pipes don't become part of the URL.
  if (options.autolinks !== false)
    mdast.push({ transforms: gfmAutolinkLiteralFromMarkdown().transforms });
  mdast.push({
    transforms: [
      (tree) =>
        formatText(
          tree,
          options.breaks !== false,
          options.unicodeEmoji !== false,
        ),
    ],
  });
  const { resolver } = options;
  if (resolver)
    return (tree: import("mdast").Root) => resolveDiscord(tree, resolver);
}

export default remarkDiscord;
export { rehypeGitLinks } from "./git-links.js";
export { rehypeDiscord, type RehypeDiscordOptions } from "./rehype.js";
