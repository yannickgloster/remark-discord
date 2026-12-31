import {
  asciiAlphanumeric,
  markdownLineEnding,
  markdownSpace,
} from "micromark-util-character";
import { attention, headingAtx } from "micromark-core-commonmark";
import { parseAngle, type DiscordAtom } from "./nodes.js";
import { codes } from "micromark-util-symbol";
import type { Construct, Extension, State, Token } from "micromark-util-types";

declare module "micromark-util-types" {
  interface Token {
    discordAtom?: DiscordAtom;
    discordSpacedBold?: boolean;
  }
  interface TokenTypeMap {
    discordAtom: "discordAtom";
    discordFence: "discordFence";
    discordShrug: "discordShrug";
    discordSubtext: "discordSubtext";
  }
}

// Bound lookahead including UTF-16 surrogate pairs. Unrecognised input falls through
// to the usual Markdown constructs, including <https://...> autolinks.
const angle: Construct = {
  tokenize(effects, ok, nok) {
    let value = "";
    const body: State = (code) => {
      if (code === codes.greaterThan) {
        const node = parseAngle(value);
        if (!node) return nok(code);
        effects.consume(code);
        effects.exit("discordAtom").discordAtom = node;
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
  previous: (code) =>
    !asciiAlphanumeric(code) &&
    code !== codes.underscore &&
    code !== codes.slash,
  tokenize(effects, ok, nok) {
    let value = "";
    const word: State = (code) => {
      if (
        code !== null &&
        (asciiAlphanumeric(code) || code === codes.underscore)
      ) {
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

// Resolve normal emphasis first. Only unmatched ** can participate in
// Discord's more permissive whitespace rules.
const asterisk: Construct = {
  ...attention,
  tokenize(effects, ok, nok) {
    const before = this.previous;
    const finish: State = (code) => {
      const token = this.events.at(-1)?.[1];
      if (
        (markdownSpace(before) || markdownSpace(code)) &&
        token?.type === "attentionSequence" &&
        this.sliceSerialize(token) === "**"
      )
        token.discordSpacedBold = true;
      return ok(code);
    };
    return attention.tokenize.call(this, effects, finish, nok);
  },
  resolveAll(events, context) {
    events = attention.resolveAll!(events, context);
    let opener: Token | undefined;
    let depth = 0;
    let paired = false;
    for (const [kind, token] of events) {
      if (kind === "exit") {
        depth--;
        continue;
      }
      // Nested spans resolve their own delimiters. Never separate spoiler
      // fences by wrapping just one of them in a new strong node.
      if (depth++ !== 0) continue;
      if (token.type === "discordFence") opener = undefined;
      if (
        token.type !== "data" ||
        token._open === undefined ||
        context.sliceSerialize(token) !== "**"
      )
        continue;

      if (opener && (opener.discordSpacedBold || token.discordSpacedBold)) {
        opener.type = token.type = "attentionSequence";
        opener._open = token._close = true;
        opener._close = token._open = false;
        paired = true;
        opener = undefined;
      } else if (token._open || token.discordSpacedBold) {
        opener = token;
      }
    }
    return paired ? attention.resolveAll!(events, context) : events;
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
};

// Match the backslash before CommonMark treats it as an underscore escape.
function literal(
  value: string,
  type: "discordShrug" | "blockQuotePrefix" | "atxHeadingSequence",
): Construct {
  return {
    partial: true,
    tokenize(effects, ok, nok) {
      let i = 0;
      const consume: State = (code) => {
        if (code !== value.charCodeAt(i)) return nok(code);
        if (!i) effects.enter(type);
        effects.consume(code);
        if (++i < value.length) return consume;
        effects.exit(type);
        return ok;
      };
      return consume;
    },
  };
}

// A triple marker opens one container for the rest of the message, including
// blank lines. Leave fenced code, lists and headings to the flow tokenizer.
const restQuote: Construct = {
  tokenize(effects, ok, nok) {
    const prefix = literal(">>> ", "blockQuotePrefix");
    return effects.check(
      prefix,
      (code) => {
        effects.enter("blockQuote", { _container: true });
        return effects.attempt(prefix, ok, nok)(code);
      },
      nok,
    );
  },
  continuation: {
    tokenize(_effects, ok) {
      return ok;
    },
  },
  exit(effects) {
    effects.exit("blockQuote");
  },
};

// Discord's single '>' cannot lazily pull in the next unprefixed line.
const lineQuote: Construct = {
  tokenize(effects, ok, nok) {
    const prefix = literal("> ", "blockQuotePrefix");
    const next: Construct = {
      partial: true,
      tokenize(effects, ok, nok) {
        return (code) => {
          effects.consume(code);
          return effects.attempt(prefix, ok, nok);
        };
      },
    };
    let chunk: Token | undefined;
    const close: State = (code) => {
      effects.exit("blockQuote");
      return ok(code);
    };
    const begin: State = (code) => {
      if (code === null) return close(code);
      if (markdownLineEnding(code))
        return effects.check(next, open, close)(code);
      return open(code);
    };
    const open: State = (code) => {
      const previous = chunk;
      chunk = effects.enter("chunkFlow", { contentType: "flow", previous });
      if (previous) previous.next = chunk;
      return content(code);
    };
    const finish: State = (code) => {
      effects.exit("chunkFlow");
      effects.exit("blockQuote");
      return ok(code);
    };
    const more: State = (code) => {
      effects.consume(code);
      effects.exit("chunkFlow");
      return effects.attempt(prefix, begin, nok);
    };
    const content: State = (code) => {
      if (code === null) return finish(code);
      if (markdownLineEnding(code))
        return effects.check(next, more, finish)(code);
      effects.consume(code);
      return content;
    };
    return effects.check(
      prefix,
      (code) => {
        effects.enter("blockQuote");
        return effects.attempt(prefix, begin, nok)(code);
      },
      nok,
    );
  },
};

// Discord list continuations must be indented. Interrupt CommonMark's
// lazy paragraph continuation before the next unindented line.
const interruptList: Construct = {
  tokenize(_effects, ok, nok) {
    return this.interrupt && this.parser.lazy[this.now().line] ? ok : nok;
  },
};

const heading: Construct = {
  ...headingAtx,
  name: undefined,
  tokenize(effects, ok, nok) {
    const prefixes = ["# ", "## ", "### "].map((value) =>
      literal(value, "atxHeadingSequence"),
    );
    return effects.check(
      prefixes,
      headingAtx.tokenize.call(this, effects, ok, nok),
      nok,
    );
  },
};

export function discordSyntax(normal: boolean): Extension {
  return {
    disable: {
      null: [
        "htmlFlow",
        "htmlText",
        "blockQuote",
        "headingAtx",
        "setextUnderline",
        // Keep GFM from consuming a closing spoiler fence as part of a URL.
        "wwwAutolink",
        "protocolAutolink",
        ...(normal ? ["labelStartLink", "labelStartImage"] : []),
      ],
    },
    document: { [codes.greaterThan]: restQuote },
    flow: {
      null: interruptList,
      [codes.dash]: subtext,
      [codes.greaterThan]: lineQuote,
      [codes.numberSign]: heading,
    },
    text: {
      [codes.asterisk]: asterisk,
      [codes.lessThan]: angle,
      [codes.atSign]: mention,
      [codes.verticalBar]: spoiler,
      [0xaf]: literal("¯\\_(ツ)_/¯", "discordShrug"),
    },
    insideSpan: { null: [asterisk] },
    attentionMarkers: { null: [codes.verticalBar] },
  };
}
