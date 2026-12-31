import { asciiAlphanumeric, markdownLineEnding } from "micromark-util-character";
import { resolveAll } from "micromark-util-resolve-all";
import { codes } from "micromark-util-symbol";
import type { Construct, Event, Extension, State, Token } from "micromark-util-types";

declare module "micromark-util-types" {
  interface TokenTypeMap {
    discordAtom: "discordAtom";
    discordFence: "discordFence";
    discordSequence: "discordSequence";
    discordSpoiler: "discordSpoiler";
    discordSubtext: "discordSubtext";
  }
}

// A command can include a group and a subcommand, each up to 32 characters.
const command = /^\/[\p{L}\p{N}\p{M}_'-]{1,32}(?: [\p{L}\p{N}\p{M}_'-]{1,32}){0,2}:\d{1,20}$/u;

// Bound lookahead including UTF-16 surrogate pairs. Unrecognised input falls through
// to the usual Markdown constructs, including <https://...> autolinks.
const angle: Construct = {
  tokenize(effects, ok, nok) {
    let value = "";
    const body: State = (code) => {
      if (code === codes.greaterThan) {
        if (
          !command.test(value) &&
          !/^(?:t:-?\d{1,12}(?::[tTdDfFsSR])?|a?:\w{1,32}:\d{1,20}|(?:@!?|@&|#)\d{1,20})$/.test(
            value,
          )
        )
          return nok(code);
        effects.consume(code);
        effects.exit("discordAtom");
        return ok;
      }
      if (
        code === null ||
        code < codes.space ||
        (code === codes.space && !value.startsWith("/")) ||
        value.length >= 216
      )
        return nok(code);
      value += String.fromCharCode(code);
      effects.consume(code);
      return body;
    };
    return (code) => {
      effects.enter("discordAtom");
      effects.consume(code);
      return body;
    };
  },
};

const mention: Construct = {
  previous: (code) => !asciiAlphanumeric(code) && code !== codes.underscore,
  tokenize(effects, ok, nok) {
    let value = "";
    const word: State = (code) => {
      if (code !== null && (asciiAlphanumeric(code) || code === codes.underscore)) {
        if (value.length === 8) return nok(code);
        value += String.fromCharCode(code);
        effects.consume(code);
        return word;
      }
      if (!/^(everyone|here|member|role)$/.test(value)) return nok(code);
      effects.exit("discordAtom");
      return ok(code);
    };
    return (code) => {
      effects.enter("discordAtom");
      effects.consume(code);
      return word;
    };
  },
};

// A flow construct makes -# a line prefix only. Reuse the text tokenizer for
// its contents so that emphasis, escapes and Discord tokens still work.
const subtext: Construct = {
  tokenize(effects, ok, nok) {
    const content: State = (code) => {
      if (code === null || markdownLineEnding(code)) {
        effects.exit("chunkText");
        effects.exit("discordSubtext");
        return ok(code);
      }
      effects.consume(code);
      return content;
    };
    return (code) => {
      effects.enter("discordSubtext");
      effects.consume(code);
      return (hash) => {
        if (hash !== codes.numberSign) return nok(hash);
        effects.consume(hash);
        return (space) => {
          if (space !== codes.space) return nok(space);
          effects.consume(space);
          return (first) => {
            if (first === null || markdownLineEnding(first)) return nok(first);
            effects.enter("chunkText", { contentType: "text" });
            return content(first);
          };
        };
      };
    };
  },
};

const spoiler: Construct = {
  tokenize(effects, ok, nok) {
    return (code) => {
      effects.enter("discordFence");
      effects.consume(code);
      return (second) => {
        if (second !== codes.verticalBar) return nok(second);
        effects.consume(second);
        effects.exit("discordFence");
        return ok;
      };
    };
  },
  // Pair actual delimiter tokens, never pipes inside escapes, code or URLs.
  // Resolve nested formatting within the pair before processing outer spans.
  resolveAll(events, context) {
    const output: Event[] = [];
    let open = -1;
    let cursor = 0;
    for (let i = 0; i < events.length; i++) {
      const [kind, token] = events[i];
      if (kind !== "enter" || token.type !== "discordFence") continue;
      if (open < 0) {
        open = i;
        continue;
      }
      const start = events[open][1];
      const group: Token = { type: "discordSpoiler", start: start.start, end: token.end };
      // Keep both fences as leaves so Micromark can split multiline spans
      // even when the closing fence is the only thing on its line.
      start.type = token.type = "discordSequence";
      while (cursor < open) output.push(events[cursor++]);
      output.push(["enter", group, context], events[open], events[open + 1]);
      const inner = events.slice(open + 2, i);
      const constructs = context.parser.constructs.insideSpan.null ?? [];
      for (const child of resolveAll(constructs, inner, context)) output.push(child);
      output.push(events[i], events[i + 1], ["exit", group, context]);
      cursor = i + 2;
      open = -1;
    }
    if (open >= 0) events[open][1].type = "data";
    if (!cursor) return events;
    while (cursor < events.length) output.push(events[cursor++]);
    // Micromark also retains the original event array for subtokenization.
    events.length = 0;
    for (const event of output) events.push(event);
    return events;
  },
};

export const discordSyntax: Extension = {
  disable: { null: ["htmlFlow", "htmlText"] },
  flow: { [codes.dash]: subtext },
  text: {
    [codes.lessThan]: angle,
    [codes.atSign]: mention,
    [codes.verticalBar]: spoiler,
  },
  insideSpan: { null: [spoiler] },
  attentionMarkers: { null: [codes.verticalBar] },
};
