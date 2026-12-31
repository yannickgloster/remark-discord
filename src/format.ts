import type {
  BlockContent,
  DefinitionContent,
  Paragraph,
  PhrasingContent,
  Root,
  RootContent,
} from "mdast";
import { visit } from "unist-util-visit";
import { findAndReplace } from "mdast-util-find-and-replace";
import emojiRegex from "emoji-regex";
import { atom, span, type DiscordSpoilerBlock } from "./nodes.js";

// Only micromark fence tokens count. Escapes, entities, code, and destinations
// cannot accidentally open or close a spoiler.
function fence(node: RootContent) {
  return node.type === "discordSpoiler" && node.token === "||";
}

function inline(nodes: PhrasingContent[]) {
  const result: PhrasingContent[] = [];
  let open = -1;
  for (const node of nodes) {
    if (!fence(node)) result.push(node);
    else if (open < 0) {
      open = result.length;
      result.push({ type: "text", value: "||", position: node.position });
    } else {
      const group = span("discordSpoiler", "spoiler");
      group.children = result.splice(open + 1);
      const start = result[open].position?.start;
      if (start && node.position)
        group.position = { start, end: node.position.end };
      result[open] = group;
      open = -1;
    }
  }
  return result;
}

type Block = BlockContent | DefinitionContent;
function slice(paragraph: Paragraph, children: PhrasingContent[]): Paragraph {
  const start = children[0]?.position?.start;
  const end = children.at(-1)?.position?.end;
  return {
    ...paragraph,
    children,
    position: start && end ? { start, end } : undefined,
  };
}

// Paired fences in different paragraphs need a block node so the HTML never
// nests a paragraph inside a span. Keep intermediate lists and code intact.
function blocks(nodes: Block[]): Block[] {
  const pairs: { block: number; index: number }[] = [];
  nodes.forEach((node, block) => {
    if (node.type === "paragraph")
      node.children.forEach((child, index) => {
        if (fence(child)) pairs.push({ block, index });
      });
  });
  const result: Block[] = [];
  let cursor = 0;
  let offset = 0;
  for (let i = 1; i < pairs.length; i += 2) {
    const start = pairs[i - 1],
      end = pairs[i];
    if (start.block === end.block) continue;
    while (cursor < start.block) {
      const node = nodes[cursor++];
      result.push(
        offset && node.type === "paragraph"
          ? slice(node, node.children.slice(offset))
          : node,
      );
      offset = 0;
    }
    const first = nodes[start.block] as Paragraph;
    const last = nodes[end.block] as Paragraph;
    if (start.index > offset)
      result.push(slice(first, first.children.slice(offset, start.index)));
    const children = nodes.slice(start.block + 1, end.block);
    if (start.index + 1 < first.children.length)
      children.unshift(slice(first, first.children.slice(start.index + 1)));
    if (end.index)
      children.push(slice(last, last.children.slice(0, end.index)));
    const group: DiscordSpoilerBlock = {
      type: "discordSpoilerBlock",
      token: "spoiler",
      children,
      data: { hName: "div", hProperties: { title: "spoiler" } },
    };
    const from = first.children[start.index].position?.start;
    const to = last.children[end.index].position?.end;
    if (from && to) group.position = { start: from, end: to };
    result.push(group);
    cursor = end.block;
    offset = end.index + 1;
    if (offset === last.children.length) {
      cursor++;
      offset = 0;
    }
  }
  if (offset) {
    const tail = nodes[cursor++] as Paragraph;
    result.push(slice(tail, tail.children.slice(offset)));
  }
  for (; cursor < nodes.length; cursor++) result.push(nodes[cursor]);
  return result;
}

export function groupSpoilers(tree: Root) {
  visit(tree, (node) => {
    if (
      node.type === "root" ||
      node.type === "listItem" ||
      node.type === "blockquote"
    ) {
      node.children = blocks(node.children as Block[]);
    } else if ("children" in node && node.children.some(fence)) {
      node.children = inline(node.children as PhrasingContent[]);
    }
  });
}

export function formatText(tree: Root, breaks: boolean, emoji: boolean) {
  if (breaks) findAndReplace(tree, [/\r\n?|\n/g, () => ({ type: "break" })]);
  if (emoji)
    findAndReplace(tree, [
      emojiRegex(),
      (name: string) => atom("discordUnicodeEmoji", name, { name }),
    ]);
}
