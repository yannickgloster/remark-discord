import assert from "node:assert/strict";
import test from "node:test";
import { unified } from "unified";
import parse from "rehype-parse";
import stringify from "rehype-stringify";
import { rehypeDiscord } from "remark-discord";

function html(options) {
  return unified()
    .use(parse, { fragment: true })
    .use(rehypeDiscord, options)
    .use(stringify);
}

test("renders Discord text directly in HTML with no Markdown pipeline", () => {
  const result = String(
    html({ locale: "en-US", timeZone: "UTC" }).processSync(
      '<p title="&lt;@1&gt;"> &lt;@1&gt; &lt;#2&gt; &lt;@&amp;3&gt; &lt;@$4&gt; &lt;:ok:5&gt; &lt;t:0:D&gt; &lt;/team add:6&gt; &lt;7:guide&gt; @everyone 👩🏽‍💻 </p>',
    ),
  );
  for (const part of [
    "unknown-user",
    "unknown-channel",
    "unknown-role",
    "unknown-game",
    ":ok:",
    "January 1, 1970",
    'data-command-id="6"',
    "/team add",
    "Server Guide",
    "discord-everyone",
    'discord-emoji">👩🏽‍💻',
  ])
    assert.ok(result.includes(part), result);
  assert.ok(result.startsWith('<p title="<@1>"> '));
  assert.ok(result.endsWith(" </p>"));
});

test("shares lookups across elements, escapes labels, and scopes the cache to one run", async () => {
  let calls = 0;
  const renderer = html({
    resolver: {
      user: async ({ id }) => {
        calls++;
        return "<Alex " + id + ">";
      },
      channel: () => "#news",
      role: () => ({ name: "Captain", color: "#369" }),
      timestamp: ({ format }) => "format " + format,
      emoji: ({ animated }) =>
        animated ? "https://example.org/ok.gif" : undefined,
    },
  });
  const input =
    "<p>&lt;@42&gt; <b>&lt;@!42&gt;</b> &lt;#1&gt; &lt;@&amp;2&gt; &lt;t:0:R&gt; &lt;a:ok:3&gt;</p>";
  const output = String(await renderer.process(input));
  assert.equal(calls, 1);
  assert.equal(output.match(/&#x3C;Alex 42>/g)?.length, 2);
  for (const part of [
    "#news",
    "--role-color: #369;",
    "Captain",
    "format R",
    "ok.gif",
  ])
    assert.ok(output.includes(part));
  await renderer.process(input);
  assert.equal(calls, 2);
});

test("keeps existing HTML, links, literal text, and code intact", () => {
  const source =
    '<div data-id="42"> **text** &amp;lt;@42&amp;gt; me@here /@here @everyone2\n</div>' +
    [
      "pre",
      "code",
      "kbd",
      "script",
      "style",
      "textarea",
      "a",
      "svg",
      "math",
      "title",
    ]
      .map((tag) => "<" + tag + ">@here</" + tag + ">")
      .join("");
  const plain = unified().use(parse, { fragment: true }).use(stringify);
  assert.equal(
    String(html().processSync(source)),
    String(plain.processSync(source)),
  );
  assert.equal(String(html({ unicodeEmoji: false }).processSync("😀")), "😀");
});

test("redacts spoilers across sibling markup, never across block elements", () => {
  const source =
    "<p>before ||<strong>private</strong> &lt;@42&gt;|| after ||literal</p>";
  assert.equal(
    String(html().processSync(source)),
    '<p>before <span class="discord-spoiler">[spoiler]</span> after ||literal</p>',
  );
  assert.match(
    String(html({ spoilers: "hidden" }).processSync(source)),
    /hidden><strong>private<\/strong> <span class="discord-user">/,
  );
  assert.match(
    String(html({ spoilers: "visible" }).processSync(source)),
    /spoiler"><strong>private/,
  );
  const unmatched = "||one<div>two</div>three||";
  assert.equal(String(html().processSync(unmatched)), unmatched);
});

test("supports hand-built trees, repeat runs and failed lookups without partial writes", async () => {
  const tree = {
    type: "root",
    children: [{ type: "text", value: "<@42> 😄 ||secret||" }],
  };
  const original = structuredClone(tree);
  await assert.rejects(
    html({
      resolver: {
        user: async () => {
          throw new Error("offline");
        },
      },
    }).run(tree),
    /offline/,
  );
  assert.deepEqual(tree, original);
  const processor = html({ resolver: { user: () => "@here" } });
  await processor.run(tree);
  const once = structuredClone(tree);
  await processor.run(tree);
  assert.deepEqual(tree, once);
  assert.equal(tree.children[0].children[0].value, "@here");
});

test("preserves malformed tokens and leaves unknown emoji as text labels", async () => {
  const result = String(
    await html({ resolver: { emoji: () => "javascript:alert(1)" } }).process(
      "&lt;t:0:invalid&gt; &lt;:wrong&gt; &lt;:wave:1&gt;",
    ),
  );
  assert.match(result, /t:0:invalid/);
  assert.match(result, /:wrong/);
  assert.match(result, /:wave:/);
  assert.doesNotMatch(result, /javascript|<img/);
});
test("keeps spoiler boundaries inside literal angle brackets", () => {
  assert.equal(
    String(html().processSync("&lt;tag ||private||&gt;")),
    '&#x3C;tag <span class="discord-spoiler">[spoiler]</span>>',
  );
});
