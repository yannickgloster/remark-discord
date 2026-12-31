import emojiRegex from "emoji-regex";
import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import { phrasing } from "hast-util-phrasing";
import { SKIP, visit } from "unist-util-visit";
import { atom, parseAngle, ping, span, type DiscordAtom } from "./nodes.js";
import { renderDiscord, type DiscordRenderOptions } from "./render.js";
import { resolveDiscord, type DiscordResolver } from "./resolve.js";

export interface RehypeDiscordOptions extends DiscordRenderOptions {
  resolver?: DiscordResolver;
  unicodeEmoji?: boolean;
}

const skip = new Set([
  "a",
  "code",
  "pre",
  "kbd",
  "samp",
  "script",
  "style",
  "title",
  "textarea",
  "template",
  "select",
  "option",
  "svg",
  "math",
  "noscript",
  "iframe",
  "xmp",
  "noembed",
  "noframes",
]);

function protectedElement(node: Element) {
  if (skip.has(node.tagName)) return true;
  const classes = node.properties.className;
  return (
    Array.isArray(classes) ? classes : String(classes ?? "").split(/\s+/)
  ).some((name) => String(name).startsWith("discord-"));
}

// HTML parsers already decode character references. Match only Discord tokens
// in text so that markup, whitespace and existing Markdown stay untouched.
const tokens =
  /<[\d@#at:\/][^<>|\r\n]{0,215}>|(?<![\w/])@(?:here|everyone|member|role)\b|\|\|/g;
const withEmoji = new RegExp(tokens.source + "|" + emojiRegex().source, "g");
type Part = Text | DiscordAtom | "||";

function splitText(value: string, pattern: RegExp): Part[] {
  const parts: Part[] = [];
  let offset = 0;
  for (const match of value.matchAll(pattern)) {
    const [raw] = match;
    const part =
      raw === "||"
        ? raw
        : raw.startsWith("<")
          ? parseAngle(raw.slice(1, -1))
          : raw.startsWith("@")
            ? ping(raw)
            : atom("discordUnicodeEmoji", raw, { name: raw });
    if (!part) continue;
    if (match.index > offset)
      parts.push({ type: "text", value: value.slice(offset, match.index) });
    parts.push(part);
    offset = match.index + raw.length;
  }
  if (offset && offset < value.length)
    parts.push({ type: "text", value: value.slice(offset) });
  return parts;
}

function replace(
  parent: Root | Element,
  parts: Map<Text, Part[]>,
  options: RehypeDiscordOptions,
) {
  const result: RootContent[] = [];
  let open = -1;
  for (const child of parent.children) {
    const pieces = child.type === "text" && parts.get(child);
    if (!pieces) {
      if (!phrasing(child)) open = -1;
      result.push(child);
      continue;
    }
    for (const part of pieces) {
      if (part === "||") {
        if (open < 0) {
          open = result.length;
          result.push({ type: "text", value: "||" });
        } else {
          // Both fences are siblings. Only inline elements can be between them.
          const children = result.splice(open + 1) as ElementContent[];
          result[open] = renderDiscord(
            span("discordSpoiler", "spoiler"),
            options,
            () => children,
          );
          open = -1;
        }
      } else if (part.type === "text") result.push(part);
      else result.push(renderDiscord(part, options, () => []));
    }
  }
  parent.children = result;
}

/** Render inline Discord tokens in an existing hast tree, without a Markdown parser. */
export function rehypeDiscord(options: RehypeDiscordOptions = {}) {
  const pattern = options.unicodeEmoji === false ? tokens : withEmoji;
  return (tree: Root) => {
    const parts = new Map<Text, Part[]>();
    const parents = new Set<Element | Root>();
    const atoms: DiscordAtom[] = [];
    visit(tree, (node, _, parent) => {
      if (node.type === "element" && protectedElement(node)) return SKIP;
      if (node.type !== "text" || !parent) return;
      const pieces = splitText(node.value, pattern);
      if (!pieces.length) return;
      parts.set(node, pieces);
      parents.add(parent);
      for (const part of pieces)
        if (part !== "||" && part.type !== "text") atoms.push(part);
    });
    const apply = () => {
      for (const parent of parents) replace(parent, parts, options);
    };
    // Resolve once per document, before making any changes to the input tree.
    if (options.resolver)
      return resolveDiscord(
        { type: "root", children: atoms },
        options.resolver,
      ).then(apply);
    apply();
  };
}
