import type {
  Parent,
  PhrasingContent,
  BlockContent,
  DefinitionContent,
} from "mdast";

export type TimestampFormat =
  "t" | "T" | "d" | "D" | "f" | "F" | "s" | "S" | "R";
export type Navigation = "customize" | "browse" | "guide" | "linked-roles";

type IdKind = "user" | "channel" | "role" | "game";
type Mention =
  | { [K in IdKind]: { kind: K; id: string } }[IdKind]
  | { kind: "everyone" | "here" | "member" | "rolePlaceholder"; id?: never };

type Fields = {
  discordMention: Mention & { displayName?: string; color?: string };
  discordEmoji: { id: string; animated: boolean; name: string; url?: string };
  discordUnicodeEmoji: { name: string; url?: string };
  discordTimestamp: {
    timestamp: number;
    date: Date;
    format: TimestampFormat;
    dateString?: string;
  };
  discordCommand: {
    id: string;
    name: string;
    fullName: string;
    subcommandGroup?: string;
    subcommand?: string;
  };
  discordGuildNavigation: {
    id: string;
    navigation: Navigation;
    roleId?: string;
  };
};

type Atom<K extends keyof Fields> = Parent &
  Fields[K] & {
    type: K;
    token: string;
    children: PhrasingContent[];
  };
type Atoms = { [K in keyof Fields]: Atom<K> };
type Span<K extends string> = Parent & {
  type: K;
  token: string;
  children: PhrasingContent[];
};
interface InlineNodes extends Atoms {
  discordSpoiler: Span<"discordSpoiler">;
  discordSubtext: Span<"discordSubtext">;
}
export interface DiscordSpoilerBlock extends Parent {
  type: "discordSpoilerBlock";
  token: "spoiler";
  children: Array<BlockContent | DefinitionContent>;
}
export type DiscordAtom = Atoms[keyof Atoms];
export type DiscordNode = InlineNodes[keyof InlineNodes] | DiscordSpoilerBlock;

declare module "mdast" {
  interface PhrasingContentMap extends InlineNodes {}
  interface RootContentMap extends InlineNodes {
    discordSpoilerBlock: DiscordSpoilerBlock;
  }
  interface BlockContentMap {
    discordSpoilerBlock: DiscordSpoilerBlock;
  }
}

export function span<K extends "discordSpoiler" | "discordSubtext">(
  type: K,
  token: string,
): Span<K> {
  return {
    type,
    token,
    data: { hName: "span", hProperties: { title: token } },
    children: [],
  };
}

export function atom<K extends keyof Fields>(
  type: K,
  token: string,
  fields: Fields[K],
): Atom<K> {
  const base: Span<K> = {
    type,
    token,
    data: { hName: "span", hProperties: { title: token } },
    children: [{ type: "text", value: token }],
  };
  return Object.assign(base, fields);
}

const command =
  /^\/([\p{L}\p{N}\p{M}_'-]{1,32}(?: [\p{L}\p{N}\p{M}_'-]{1,32}){0,2}):(\d{1,20})$/u;
const sigils = {
  "@": "user",
  "@!": "user",
  "@&": "role",
  "@$": "game",
  "#": "channel",
} as const;

export function parseAngle(value: string): DiscordAtom | undefined {
  const token = "<" + value + ">";
  const mention = /^(@[!&$]?|#)(\d{1,20})$/.exec(value);
  if (mention)
    return atom("discordMention", token, {
      kind: sigils[mention[1] as keyof typeof sigils],
      id: mention[2],
    });
  const emoji = /^(a?):(\w{1,32}):(\d{1,20})$/.exec(value);
  if (emoji)
    return atom("discordEmoji", token, {
      animated: !!emoji[1],
      name: emoji[2],
      id: emoji[3],
    });
  const time = /^t:(-?\d{1,12})(?::([tTdDfFsSR]))?$/.exec(value);
  if (time) {
    const timestamp = Number(time[1]);
    return atom("discordTimestamp", token, {
      timestamp,
      date: new Date(timestamp * 1000),
      format: (time[2] ?? "f") as TimestampFormat,
    });
  }
  const nav =
    /^(\d{1,20}):(?:(customize|browse|guide)|linked-roles(?::(\d{1,20}))?)$/.exec(
      value,
    );
  if (nav)
    return atom("discordGuildNavigation", token, {
      id: nav[1],
      navigation: (nav[2] ?? "linked-roles") as Navigation,
      roleId: nav[3],
    });
  const cmd = command.exec(value);
  if (cmd) {
    const [, fullName, id] = cmd;
    const parts = fullName.split(" ");
    return atom("discordCommand", "/" + fullName, {
      id,
      fullName,
      name: parts[0],
      subcommandGroup: parts.length === 3 ? parts[1] : undefined,
      subcommand: parts.length > 1 ? parts.at(-1) : undefined,
    });
  }
}

export function ping(value: string) {
  const kind =
    value === "@role"
      ? "rolePlaceholder"
      : (value.slice(1) as "here" | "everyone" | "member");
  return atom("discordMention", value, { kind });
}
