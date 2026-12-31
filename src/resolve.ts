import type { Root } from "mdast";
import { visit } from "unist-util-visit";
import type { DiscordAtom } from "./nodes.js";

type Result<T> = T | null | undefined;
type Lookup<K, T = string> = (node: K) => Result<T> | Promise<Result<T>>;
type Atom<K> = Extract<DiscordAtom, { type: K }>;
type ById<K> = Atom<"discordMention"> & { kind: K; id: string };

export interface DiscordResolver {
  user?: Lookup<ById<"user">>;
  channel?: Lookup<ById<"channel">>;
  game?: Lookup<ById<"game">>;
  role?: Lookup<ById<"role">, string | { name: string; color?: string }>;
  emoji?: Lookup<Atom<"discordEmoji">>;
  unicodeEmoji?: Lookup<Atom<"discordUnicodeEmoji">>;
  timestamp?: Lookup<Atom<"discordTimestamp">>;
}

export async function resolveDiscord(tree: Root, resolver: DiscordResolver) {
  // Scope promises to one document. The same ID may have a different label
  // in another server, even when the processor is shared.
  type Value = Result<string | { name: string; color?: string }>;
  const cache = new Map<string, Promise<Value>>();
  function cached(key: string, lookup: () => Value | Promise<Value>) {
    let promise = cache.get(key);
    if (!promise) {
      promise = Promise.resolve().then(lookup);
      cache.set(key, promise);
    }
    return promise;
  }

  const pending: Promise<void>[] = [];
  visit(tree, (node) => {
    if (node.type === "discordMention" && node.id !== undefined) {
      const promise = cached(node.kind + ":" + node.id, () => {
        switch (node.kind) {
          case "user":
            return resolver.user?.(node);
          case "channel":
            return resolver.channel?.(node);
          case "role":
            return resolver.role?.(node);
          case "game":
            return resolver.game?.(node);
        }
      });
      pending.push(
        promise.then((value) => {
          if (typeof value === "string") node.displayName = value;
          else if (value) {
            node.displayName = value.name;
            node.color = value.color;
          }
        }),
      );
    } else if (
      node.type === "discordEmoji" ||
      node.type === "discordUnicodeEmoji" ||
      node.type === "discordTimestamp"
    ) {
      const promise = cached(node.type + ":" + node.token, () => {
        switch (node.type) {
          case "discordEmoji":
            return resolver.emoji?.(node);
          case "discordUnicodeEmoji":
            return resolver.unicodeEmoji?.(node);
          case "discordTimestamp":
            return resolver.timestamp?.(node);
        }
      });
      pending.push(
        promise.then((value) => {
          if (typeof value !== "string") return;
          if (node.type === "discordTimestamp") node.dateString = value;
          else node.url = value;
        }),
      );
    }
  });
  await Promise.all(pending);
}
