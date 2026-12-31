import assert from "node:assert/strict";
import test from "node:test";
import { unified } from "unified";
import parse from "remark-parse";
import rehype from "remark-rehype";
import stringify from "rehype-stringify";
import remarkDiscord from "remark-discord";

const parser = unified().use(parse).use(remarkDiscord);
const html = parser().use(rehype).use(stringify);
const render = (input) => String(html.processSync(input));
const inline = (input) => parser.parse(input).children[0].children;

test("parses mentions, timestamps, emoji and slash commands", () => {
  const tokens = [
    "<@1>",
    "<@!2>",
    "<#3>",
    "<@&4>",
    "@here",
    "@everyone",
    "<t:-123:R>",
    "<:wave:42>",
    "<a:wave:42>",
    "</team roster add:123>",
  ];
  const nodes = inline(tokens.join(" ")).filter((n) => n.type !== "text");
  assert.deepEqual(
    nodes.map((n) => n.type),
    [
      ...Array(6).fill("discordMention"),
      "discordTimestamp",
      "discordEmoji",
      "discordEmoji",
      "discordCommand",
    ],
  );
  assert.deepEqual(
    nodes.map((n) => n.token),
    [...tokens.slice(0, -1), "/team roster add"],
  );
});

test("keeps nested formatting, code and escapes inside a spoiler", () => {
  assert.equal(
    render("**||__score__ `||` \\|\\|||**"),
    '<p><strong><span title="spoiler"><ins>score</ins> <code>||</code> ||</span></strong></p>',
  );
});

test("pairs multiline spoilers and preserves unmatched pipes", () => {
  assert.equal(
    render("||\n**hidden**\n||\n||unfinished"),
    '<p><span title="spoiler"><br>\n<strong>hidden</strong><br>\n</span><br>\n||unfinished</p>',
  );
});

test("leaves escapes, code, malformed tokens and email-like text alone", () => {
  assert.deepEqual(
    inline("\\<@42> <t:123:invalid> a@here @everyone2 `||x||`").map(
      (n) => n.type,
    ),
    ["text", "inlineCode"],
  );
  assert.equal(parser.parse("```\n<@42>\n```").children[0].value, "<@42>");
});

test("recognizes subtext only at the start of a line", () => {
  assert.equal(
    render("a -# b\n-# **note**"),
    '<p>a -# b</p>\n<p><span title="subtext"><strong>note</strong></span></p>',
  );
});

test("uses Discord heading levels and preserves autolinks while treating HTML as text", () => {
  assert.equal(
    render("# Top\n\nTitle\n==="),
    "<h1>Top</h1>\n<p>Title<br>\n===</p>",
  );
  assert.deepEqual(
    inline("<https://example.org> <script>").map((n) => n.type),
    ["link", "text"],
  );
});

test("keeps Discord IDs as strings and identifies every mention kind", () => {
  const id = "12345678901234567890";
  for (const [prefix, kind] of [
    ["@", "user"],
    ["@!", "user"],
    ["@&", "role"],
    ["#", "channel"],
    ["@$", "game"],
  ]) {
    const [node] = inline("<" + prefix + id + ">");
    assert.equal(node.kind, kind);
    assert.equal(node.id, id);
  }
  assert.deepEqual(
    inline("@here @everyone @role @member")
      .filter((n) => n.kind)
      .map((n) => n.kind),
    ["here", "everyone", "rolePlaceholder", "member"],
  );
});

test("parses structured command paths without exposing the ID in the label", () => {
  for (const name of ["help", "team join", "team roster add", "हिन्दी résumé"]) {
    const [command] = inline("</" + name + ":123>");
    assert.equal(command.fullName, name);
    assert.equal(command.id, "123");
    assert.equal(command.name, name.split(" ")[0]);
    assert.equal(command.token, "/" + name);
    assert.equal(command.subcommand, name.split(" ").slice(1).at(-1));
    assert.equal(
      command.subcommandGroup,
      name.includes("roster") ? "roster" : undefined,
    );
  }
  assert.equal(inline("</a b c d:123>")[0].type, "text");
});

test("parses all guild navigation targets and an optional linked role", () => {
  for (const target of [
    "guide",
    "customize",
    "browse",
    "linked-roles",
    "linked-roles:987",
  ]) {
    const [node] = inline("<123:" + target + ">");
    assert.equal(node.type, "discordGuildNavigation");
    assert.equal(node.navigation, target.split(":")[0]);
    assert.equal(node.roleId, target.split(":")[1]);
    assert.equal(node.id, "123");
  }
  assert.equal(inline("<123:guide:987>")[0].type, "text");
});

test("retains format and date for all timestamp styles, including pre-epoch values", () => {
  for (const format of "tTdDfFsSR") {
    const [node] = inline("<t:-1:" + format + ">");
    assert.equal(node.timestamp, -1);
    assert.equal(node.date.getTime(), -1000);
    assert.equal(node.format, format);
  }
  assert.equal(inline("<t:0>")[0].format, "f");
});

test("recognizes complete emoji sequences, and preserves shrug and escaped tokens", () => {
  const nodes = inline("👩🏽‍💻🇮🇪❤️ <:wave:1> <a:party:2>").filter(
    (n) => n.type !== "text",
  );
  assert.deepEqual(
    nodes.map((n) => n.name),
    ["👩🏽‍💻", "🇮🇪", "❤️", "wave", "party"],
  );
  assert.deepEqual(
    nodes.slice(-2).map((n) => [n.animated, n.id]),
    [
      [false, "1"],
      [true, "2"],
    ],
  );
  assert.equal(render("¯\\_(ツ)_/¯"), "<p>¯\\_(ツ)_/¯</p>");
  assert.equal(
    render("`😀` \\<123:guide>"),
    "<p><code>😀</code> &#x3C;123:guide></p>",
  );
});

test("quotes one line or all remaining blocks, preserving quoted code", () => {
  assert.equal(
    render("> one\n> two\nthree"),
    "<blockquote>\n<p>one<br>\ntwo</p>\n</blockquote>\n<p>three</p>",
  );
  assert.equal(
    render(">>> one\n\n# two\nthree"),
    "<blockquote>\n<p>one</p>\n<h1>two</h1>\n<p>three</p>\n</blockquote>",
  );
  assert.match(
    render("> ```\n> **code**\n> ```"),
    /<code>\*\*code\*\*\n<\/code>/,
  );
  assert.doesNotThrow(() => render("> \ntext\n> \n> a\n> \n"));
  assert.equal(render("\\>>> literal"), "<p>>>> literal</p>");
});

test("supports three heading levels, strikethrough, bare URLs and literal single tildes", () => {
  assert.equal(
    render("# one\n## two\n### three\n#### four"),
    "<h1>one</h1>\n<h2>two</h2>\n<h3>three</h3>\n<p>#### four</p>",
  );
  assert.equal(
    render("~~**gone**~~ ~ok~\nhttps://example.org."),
    '<p><del><strong>gone</strong></del> ~ok~<br>\n<a href="https://example.org">https://example.org</a>.</p>',
  );
  assert.equal(
    render("`https://example.org`"),
    "<p><code>https://example.org</code></p>",
  );
});

test("supports normal and extended link modes and independent syntax options", () => {
  const normal = unified()
    .use(parse)
    .use(remarkDiscord, {
      mode: "normal",
      breaks: false,
      autolinks: false,
      unicodeEmoji: false,
      strikethrough: false,
    })
    .use(rehype)
    .use(stringify);
  const source = "[read](https://example.org)\n~~gone~~ 😀";
  assert.equal(String(normal.processSync(source)), "<p>" + source + "</p>");
  assert.match(render(source), /<a href="https:\/\/example.org">read<\/a>/);
});

test("allows a trailing space inside bold before a bare URL", () => {
  assert.equal(render("**x **"), "<p><strong>x </strong></p>");
  assert.equal(
    render("**👉 Register and more info: **https://example.org/alumni"),
    '<p><strong><span title="👉">👉</span> Register and more info: </strong><a href="https://example.org/alumni">https://example.org/alumni</a></p>',
  );
  assert.equal(render("*x ** y*"), "<p><em>x ** y</em></p>");
  assert.equal(render("*x * and __y __"), "<p>*x * and __y __</p>");
});

test("allows spaces inside Discord bold without changing adjacent formatting", () => {
  assert.equal(
    render("The ** Spring Season** begins **next week**"),
    "<p>The <strong> Spring Season</strong> begins <strong>next week</strong></p>",
  );
  assert.equal(
    render("Prizes for** 1st and 2nd place only**"),
    "<p>Prizes for<strong> 1st and 2nd place only</strong></p>",
  );
  assert.equal(
    render("**See *details* **today"),
    "<p><strong>See <em>details</em> </strong>today</p>",
  );
  assert.equal(
    render("🎯 ** What’s Live This Week**"),
    '<p><span title="🎯">🎯</span> <strong> What’s Live This Week</strong></p>',
  );
  assert.equal(
    render("\\*\\* literal** and `** code**`"),
    "<p>** literal** and <code>** code**</code></p>",
  );
});

test("ends a list before unindented announcement text", () => {
  assert.equal(
    render(
      "- Prize pool\n-** Min value of €2.4K** via cash and product\n- More",
    ),
    "<ul>\n<li>Prize pool</li>\n</ul>\n<p>-<strong> Min value of €2.4K</strong> via cash and product</p>\n<ul>\n<li>More</li>\n</ul>",
  );
  assert.equal(
    render("- Winner\n  continued\n[Standings](https://example.org)"),
    '<ul>\n<li>Winner<br>\ncontinued</li>\n</ul>\n<p><a href="https://example.org">Standings</a></p>',
  );
});

test("preserves ordinary bold pairs before matching spaced markers", () => {
  assert.equal(
    render("2 ** 3 **more**"),
    "<p>2 ** 3 <strong>more</strong></p>",
  );
  assert.equal(
    render("2 ** 3 ||secret **more**||"),
    '<p>2 ** 3 <span title="spoiler">secret <strong>more</strong></span></p>',
  );
  assert.equal(
    render("**first ** and **second **"),
    "<p><strong>first </strong> and <strong>second </strong></p>",
  );
});
