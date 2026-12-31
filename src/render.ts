import type { Element, ElementContent, Properties, Text } from "hast";
import { defaultHandlers, type Handlers, type State } from "mdast-util-to-hast";
import type { DiscordNode, TimestampFormat } from "./nodes.js";

type DateOptions = Pick<Intl.DateTimeFormatOptions, "timeZone"> & {
  locale?: string;
  now?: Date;
};
const formats: Record<
  Exclude<TimestampFormat, "R">,
  Intl.DateTimeFormatOptions
> = {
  t: { timeStyle: "short" },
  T: { timeStyle: "medium" },
  d: { dateStyle: "short" },
  D: { dateStyle: "long" },
  f: { dateStyle: "long", timeStyle: "short" },
  F: { dateStyle: "full", timeStyle: "short" },
  s: { dateStyle: "short", timeStyle: "short" },
  S: { dateStyle: "short", timeStyle: "medium" },
};

export function formatDiscordTimestamp(
  {
    date,
    format,
  }: Pick<
    Extract<DiscordNode, { type: "discordTimestamp" }>,
    "date" | "format"
  >,
  { locale, timeZone, now = new Date() }: DateOptions = {},
) {
  if (format !== "R")
    return new Intl.DateTimeFormat(locale, {
      ...formats[format],
      timeZone,
    }).format(date);
  const seconds = (date.getTime() - now.getTime()) / 1000;
  const units = [
    ["year", 31536000],
    ["month", 2592000],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
    ["second", 1],
  ] as const;
  const [unit, size] =
    units.find(([, scale]) => Math.abs(seconds) >= scale) ?? units[5];
  return new Intl.RelativeTimeFormat(locale).format(
    Math.round(seconds / size),
    unit,
  );
}

export interface DiscordRenderOptions extends DateOptions {
  spoilers?: "redact" | "hidden" | "visible";
}

function text(value: string): Text {
  return { type: "text", value };
}

function webUrl(value: string | undefined) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {
    /* Unusable resolver result: keep the text fallback. */
  }
}

export function createDiscordHandlers(
  options: DiscordRenderOptions = {},
): Handlers {
  function render(state: State, node: DiscordNode): Element {
    function element(
      tagName: string,
      kind: string,
      children: ElementContent[],
      properties: Properties = {},
    ): Element {
      const result: Element = {
        type: "element",
        tagName,
        properties: { className: ["discord-" + kind], ...properties },
        children,
      };
      state.patch(node, result);
      return result;
    }
    switch (node.type) {
      case "discordMention": {
        const kind = node.kind === "rolePlaceholder" ? "role" : node.kind;
        const style =
          node.color && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(node.color)
            ? { style: "--role-color: " + node.color + ";" }
            : {};
        return element(
          "span",
          kind,
          [
            text(
              node.displayName ?? (node.id ? "unknown-" + kind : node.token),
            ),
          ],
          style,
        );
      }
      case "discordCommand":
        return element("span", "command", [text(node.token)], {
          dataCommandId: node.id,
        });
      case "discordTimestamp":
        return element(
          "time",
          "timestamp",
          [text(node.dateString ?? formatDiscordTimestamp(node, options))],
          { dateTime: node.date.toISOString() },
        );
      case "discordEmoji":
      case "discordUnicodeEmoji": {
        const url = webUrl(node.url);
        const label =
          node.type === "discordEmoji" ? ":" + node.name + ":" : node.name;
        return url
          ? element("img", "emoji", [], { src: url, alt: label })
          : element("span", "emoji", [text(label)]);
      }
      case "discordGuildNavigation": {
        const names = {
          guide: "Server Guide",
          browse: "Browse Channels",
          customize: "Channels & Roles",
          "linked-roles": "Linked Roles",
        };
        return element("span", "navigation", [text(names[node.navigation])], {
          dataGuildId: node.id,
          dataNavigation: node.navigation,
          dataRoleId: node.roleId,
        });
      }
      case "discordSubtext":
        return element("small", "subtext", state.all(node));
      case "discordSpoiler":
      case "discordSpoilerBlock": {
        const mode = options.spoilers ?? "redact";
        return element(
          node.type === "discordSpoiler" ? "span" : "div",
          "spoiler",
          mode === "redact" ? [text("[spoiler]")] : state.all(node),
          { hidden: mode === "hidden" },
        );
      }
    }
  }
  return {
    link(state, node) {
      return webUrl(node.url) || /^mailto:/i.test(node.url)
        ? defaultHandlers.link(state, node)
        : state.all(node);
    },
    image(state, node) {
      return webUrl(node.url)
        ? defaultHandlers.image(state, node)
        : text(node.alt ?? "");
    },
    linkReference(state, node) {
      const def = state.definitionById.get(node.identifier.toUpperCase());
      return !def || webUrl(def.url) || /^mailto:/i.test(def.url)
        ? defaultHandlers.linkReference(state, node)
        : state.all(node);
    },
    imageReference(state, node) {
      const def = state.definitionById.get(node.identifier.toUpperCase());
      return !def || webUrl(def.url)
        ? defaultHandlers.imageReference(state, node)
        : text(node.alt ?? "");
    },
    discordMention: render,
    discordEmoji: render,
    discordUnicodeEmoji: render,
    discordTimestamp: render,
    discordCommand: render,
    discordGuildNavigation: render,
    discordSubtext: render,
    discordSpoiler: render,
    discordSpoilerBlock: render,
  };
}
export const discordRemarkRehypeHandlers = createDiscordHandlers();
