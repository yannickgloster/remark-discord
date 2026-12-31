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
  const tokens = ["<@1>", "<@!2>", "<#3>", "<@&4>", "@here", "@everyone",
    "<t:-123:R>", "<:wave:42>", "<a:wave:42>", "</team roster add:123>"];
  const nodes = inline(tokens.join(" ")).filter(n => n.type !== "text");
  assert.deepEqual(nodes.map(n => n.type), [
    ...Array(6).fill("discordMention"), "discordTimestamp", "discordEmoji",
    "discordEmoji", "discordCommand"
  ]);
  assert.deepEqual(nodes.map(n => n.token), [...tokens.slice(0, -1), "/team roster add"]);
});

test("keeps nested formatting, code and escapes inside a spoiler", () => {
  assert.equal(render("**||__score__ `||` \\|\\|||**"),
    '<p><strong><span title="spoiler"><ins>score</ins> <code>||</code> ||</span></strong></p>');
});

test("pairs multiline spoilers and preserves unmatched pipes", () => {
  assert.equal(render("||\n**hidden**\n||\n||unfinished"),
    '<p><span title="spoiler"><strong>hidden</strong></span>\n||unfinished</p>');
});

test("leaves escapes, code, malformed tokens and email-like text alone", () => {
  assert.deepEqual(inline("\\<@42> <t:123:invalid> a@here @everyone2 `||x||`").map(n => n.type),
    ["text", "inlineCode"]);
  assert.equal(parser.parse("```\n<@42>\n```").children[0].value, "<@42>");
});

test("recognizes subtext only at the start of a line", () => {
  assert.equal(render("a -# b\n-# **note**"),
    '<p>a -# b</p>\n<p><span title="subtext"><strong>note</strong></span></p>');
});

test("demotes level one headings and preserves autolinks while treating HTML as text", () => {
  assert.equal(render("# Top\n\nTitle\n==="), "<h2>Top</h2>\n<h2>Title</h2>");
  assert.deepEqual(inline("<https://example.org> <script>").map(n => n.type), ["link", "text"]);
});
