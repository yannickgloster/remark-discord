import test from "node:test";
import assert from "node:assert/strict";
import { unified } from "unified";
import parse from "remark-parse";
import gfm from "remark-gfm";
import rehype from "remark-rehype";
import stringify from "rehype-stringify";
import discord, {
  createDiscordHandlers,
  discordRemarkRehypeHandlers,
  formatDiscordTimestamp,
  rehypeGitLinks,
} from "remark-discord";

function html(options = {}, handlers = discordRemarkRehypeHandlers) {
  return unified()
    .use(parse)
    .use(discord, options)
    .use(rehype, { handlers })
    .use(stringify);
}

test("resolves labels once per message with distinct caches per kind and server", async () => {
  let calls = 0;
  const processor = html({
    resolver: {
      user: async ({ id }) => {
        calls++;
        return "Alex " + id;
      },
      role: () => ({ name: "Staff", color: "#a0b1c2" }),
      channel: () => "news",
      game: () => "Game",
      emoji: ({ name, id, animated }) =>
        "https://cdn.example.org/" + name + id + (animated ? ".gif" : ".png"),
      unicodeEmoji: () => "https://cdn.example.org/smile.svg",
      timestamp: ({ format }) => "time " + format,
    },
  });
  const result = String(
    await processor.process(
      "<@1> <@!1> <@&1> <#1> <@$1> <a:wave:1> 🙂 <t:0:R>",
    ),
  );
  assert.equal(calls, 1);
  for (const value of [
    "Alex 1",
    "--role-color: #a0b1c2;",
    "Staff",
    "news",
    "Game",
    "wave1.gif",
    "smile.svg",
    'datetime="1970-01-01T00:00:00.000Z"',
    "time R",
  ])
    assert.ok(result.includes(value), value);
  await processor.process("<@1>");
  assert.equal(calls, 2);
});

test("handles missing data and rejects unsafe resolver values", async () => {
  const result = String(
    await html({
      resolver: {
        user: () => null,
        channel: () => "<script>",
        role: () => ({ name: "staff", color: "red; background:url(x)" }),
        emoji: () => "javascript:alert(1)",
      },
    }).process("<@1> <#2> <@&3> <:wave:4>"),
  );
  assert.match(result, /unknown-user/);
  assert.match(result, /:wave:/);
  assert.doesNotMatch(result, /<script|style=|<img/);
  await assert.rejects(
    html({
      resolver: {
        user: () => {
          throw new Error("offline");
        },
      },
    }).process("<@1>"),
    /offline/,
  );
});

test("formats dates with an explicit locale, timezone and reference time", () => {
  const input = { date: new Date(0), format: "R" };
  const opts = { locale: "en-US", timeZone: "UTC", now: new Date(120000) };
  assert.equal(formatDiscordTimestamp(input, opts), "2 minutes ago");
  for (const format of "tTdDfFsS")
    assert.ok(formatDiscordTimestamp({ ...input, format }, opts));
  assert.match(
    String(html({}, createDiscordHandlers(opts)).processSync("<t:0:D>")),
    /January 1, 1970/,
  );
});

test("redacts inline and multi-paragraph spoilers including links and intermediate blocks", () => {
  const source =
    "before ||first\n\n# Secret\n\n[hidden](https://example.org)\n\nlast|| after ||again||";
  const result = String(html().processSync(source));
  assert.doesNotMatch(result, /first|Secret|hidden|example.org|last|again/);
  assert.equal(result.match(/\[spoiler\]/g).length, 2);
  assert.match(result, /before.*after/s);
  assert.match(
    String(
      html({}, createDiscordHandlers({ spoilers: "hidden" })).processSync(
        "||**hi**||",
      ),
    ),
    /hidden><strong>hi/,
  );
  assert.match(
    String(
      html({}, createDiscordHandlers({ spoilers: "visible" })).processSync(
        "||**hi**||",
      ),
    ),
    /spoiler"><strong>hi/,
  );
});

test("pairs multiple block spoilers while leaving code, escapes, and unmatched fences alone", () => {
  const source = "A ||one\n\ntwo|| B ||three\n\nfour|| C ||literal";
  const result = String(html().processSync(source));
  assert.doesNotMatch(result, /one|two|three|four/);
  assert.match(result, /A .* B .* C \|\|literal/s);
  assert.match(String(html().processSync("\\|\\|ok\n\n`||`")), /\|\|ok/);
});

test("GFM in either plugin order preserves spoilers around URLs", () => {
  for (const p of [
    unified().use(parse).use(gfm).use(discord),
    unified().use(parse).use(discord).use(gfm),
  ]) {
    const output = String(
      p
        .use(rehype, { handlers: discordRemarkRehypeHandlers })
        .use(stringify)
        .processSync("||https://example.org|| ~~ok~~"),
    );
    assert.doesNotMatch(output, /example/);
    assert.match(output, /<del>ok<\/del>/);
  }
});

test("shortens Git URLs and preserves custom labels, other hosts, and link targets", () => {
  const git = html().use(rehypeGitLinks);
  for (const [path, suffix] of [
    ["", "org/repo"],
    ["/commit/" + "a".repeat(40), "@aaaaaaa"],
    ["/pull/23", "#23"],
    ["/issues/1", "#1"],
    ["/compare/old...new", "@old...new"],
    ["/tree/main/src", "@main"],
    ["/blob/main/file.ts", ":file.ts"],
  ]) {
    const url = "https://github.com/org/repo" + path;
    const result = String(git.processSync(url));
    assert.ok(result.includes('href="' + url + '"'));
    assert.ok(result.includes(suffix));
    assert.match(result, /git-link/);
  }
  assert.match(
    String(git.processSync("https://gitlab.com/org/repo/-/issues/2")),
    /gitlab.com:org\/repo/,
  );
  assert.doesNotMatch(
    String(
      git.processSync(
        "[label](https://github.com/org/repo) https://example.org/org/repo",
      ),
    ),
    /git-link/,
  );
});

test("keeps an unindented spoiler boundary outside the last list item", () => {
  const result = String(html().processSync("||\n- secret\n- hidden\n||"));
  assert.equal(result, '<div class="discord-spoiler">[spoiler]</div>');
});

test("filters unsupported link and image schemes and preserves safe URLs", () => {
  const input =
    "[bad](javascript:alert(1)) ![alt](data:text/plain,abc) [ref][id] https://example.com/@here\n\n[id]: javascript:alert(2)";
  const result = String(html().processSync(input));
  assert.doesNotMatch(result, /javascript:|data:|<img|discord-here/);
  assert.match(result, /href="https:\/\/example.com\/@here"/);
});

test("renders subtext, navigation, command paths, and fallback labels", () => {
  const result = String(
    html().processSync(
      "-# <123:linked-roles:456> </team join:1> <@&42> <#2> @everyone",
    ),
  );
  for (const value of [
    "<small",
    'data-guild-id="123"',
    'data-role-id="456"',
    "/team join",
    "unknown-role",
    "unknown-channel",
    "@everyone",
  ])
    assert.ok(result.includes(value), value);
});

test("spaced bold markers cannot pull text out of spoilers", () => {
  const processor = html({}, discordRemarkRehypeHandlers);
  for (const source of [
    "2 ** 3 ||secret **more**||",
    "2 ** 3 ||secret **more||",
    "||secret ** more|| 2 ** 3",
    "2 ** 3 ||secret **more\n\nend||",
  ]) {
    const result = String(processor.processSync(source));
    assert.match(result, /\[spoiler\]/);
    assert.doesNotMatch(result, /secret|more/);
  }
});
