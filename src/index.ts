import type {} from "remark-parse";
import type { Parent, PhrasingContent } from "mdast";
import type { Extension } from "mdast-util-from-markdown";
import type { Processor } from "unified";
import { discordSyntax } from "./micromark.js";

type DiscordType =
  | "discordMention"
  | "discordTimestamp"
  | "discordEmoji"
  | "discordCommand"
  | "discordSpoiler"
  | "discordSubtext";

type DiscordNodes = {
  [K in DiscordType]: Parent & {
    type: K;
    token: string;
    children: PhrasingContent[];
  };
};

export type DiscordNode = DiscordNodes[DiscordType];

declare module "mdast" {
  interface PhrasingContentMap extends DiscordNodes {}
  interface RootContentMap extends DiscordNodes {}
}

// Preserve the token for renderers that consume the generated span.
function span(type: DiscordNode["type"], token: string): DiscordNode {
  return { type, token, data: { hName: "span", hProperties: { title: token } }, children: [] };
}

function atom(value: string) {
  if (value.startsWith("</")) return span("discordCommand", value.slice(1, value.lastIndexOf(":")));
  if (value.startsWith("<t:")) return span("discordTimestamp", value);
  if (/^<a?:/.test(value)) return span("discordEmoji", value);
  return span("discordMention", value);
}

export const discordFromMarkdown: Extension = {
  enter: {
    discordAtom(token) {
      const value = this.sliceSerialize(token);
      const node = atom(value);
      node.children.push({ type: "text", value: node.token });
      this.enter(node, token);
    },
    discordSpoiler(token) {
      this.enter(span("discordSpoiler", "spoiler"), token);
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
    discordSpoiler(token) {
      this.exit(token);
    },
    discordSubtext(token) {
      this.exit(token);
      this.exit(token);
    },
    // CommonMark already handles nesting and escaping of double underscores.
    strongSequence(token) {
      const node = this.stack.at(-1);
      if (node?.type === "strong" && this.sliceSerialize(token) === "__") {
        node.data = { ...node.data, hName: "ins" };
      }
    },
    // Reserve h1 for the page title, including Setext headings.
    setextHeadingLineSequence() {
      const node = this.stack.at(-1);
      if (node?.type === "heading") node.depth = 2;
    },
    atxHeading(token) {
      const node = this.stack.at(-1);
      if (node?.type === "heading" && node.depth === 1) node.depth = 2;
      this.exit(token);
    },
  },
};

export function remarkDiscord(this: Processor) {
  const data = this.data();
  (data.micromarkExtensions ??= []).push(discordSyntax);
  (data.fromMarkdownExtensions ??= []).push(discordFromMarkdown);
}

export default remarkDiscord;
