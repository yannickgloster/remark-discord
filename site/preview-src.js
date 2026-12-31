// Build the plugin first, then run npm ci && npm run build in this folder.
import Prism from "prismjs";
import { unified } from "unified";
import parse from "remark-parse";
import bridge from "remark-rehype";
import stringify from "rehype-stringify";
import discord, { createDiscordHandlers } from "../dist/index.js";

Prism.manual = true;
const local = document.querySelector("#local");
const eventTime = new Date(1800039600 * 1000);
local.dateTime = eventTime.toISOString();
local.textContent = eventTime.toLocaleTimeString(undefined, {
  hour: "numeric",
  minute: "2-digit",
});
function highlight(block, text, language) {
  block.innerHTML = Prism.highlight(text, Prism.languages[language], language);
}
for (const block of document.querySelectorAll("pre[data-lang]")) {
  highlight(block, block.textContent, block.dataset.lang);
}

const renderer = unified()
  .use(parse)
  .use(discord, {
    resolver: {
      user: ({ id }) => (id === "42" ? "@Ace" : null),
      channel: ({ id }) => (id === "7" ? "#movie-night" : null),
      role: ({ id }) => (id === "8" ? "@Movie Crew" : null),
    },
  })
  .use(bridge, { handlers: createDiscordHandlers({ spoilers: "hidden" }) })
  .use(stringify);
const samples = [
  {
    channel: "# general",
    message:
      "🍿 **Movie night!**\n<@&8>, meet in <#7> at <t:1800039600:t>.\n\n<@42>, you picked the last one. Can we watch something that won’t make me cry this time?",
  },
  {
    channel: "# book-club",
    message:
      "**Chapter 12 spoilers**\n<@42>, you were right about the missing key.\n\nI can’t believe ||the cat had it the whole time.||",
  },
  {
    channel: "# study-room",
    message:
      "Anyone up for a **study break**? ☕\nI’m grabbing coffee. Back at <t:1800039600:t> for flashcards.\n\nUse </remind:42> if you want a nudge.",
  },
];
const find = (s) => document.querySelector(s);
const source = find("#source"),
  result = find("#result"),
  html = find("#html");
let current = 0,
  revision = 0;
// Only display formatting. Pasted links and images must not navigate or fetch.
function display(node) {
  if (node.type === "text") return document.createTextNode(node.value);
  const allowed = [
    "p",
    "span",
    "strong",
    "em",
    "del",
    "u",
    "br",
    "blockquote",
    "ul",
    "li",
    "ol",
    "h1",
    "h2",
    "h3",
    "pre",
    "code",
    "div",
    "small",
  ];
  const el = allowed.includes(node.tagName)
    ? document.createElement(node.tagName)
    : document.createDocumentFragment();
  if (node.properties?.className && el.nodeType === 1)
    el.className = node.properties.className.join(" ");
  for (const child of node.children ?? []) el.append(display(child));
  if (node.properties?.hidden) {
    const wrapper = document.createElement("span"),
      button = document.createElement("button");
    el.hidden = true;
    button.textContent = "Reveal spoiler";
    button.setAttribute("aria-expanded", "false");
    button.onclick = () => {
      el.hidden = !el.hidden;
      button.textContent = el.hidden ? "Reveal spoiler" : "Hide spoiler";
      button.setAttribute("aria-expanded", String(!el.hidden));
    };
    wrapper.append(button, " ", el);
    return wrapper;
  }
  return el;
}
async function update() {
  const id = ++revision;
  try {
    const tree = await renderer.run(renderer.parse(source.value));
    if (id !== revision) return;
    highlight(html, renderer.stringify(tree), "markup");
    result.replaceChildren(display(tree));
  } catch {
    if (id === revision)
      result.textContent = html.textContent =
        "Could not render this message. Try resetting the example.";
  }
}
const buttons = document.querySelectorAll(".switches button");
function select(i) {
  current = i;
  buttons.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
  find("#channel").textContent = samples[i].channel;
  source.value = samples[i].message;
  update();
}
buttons.forEach((b, i) => (b.onclick = () => select(i)));
find("#reset").onclick = () => select(current);
find("#toggle").onclick = (e) => {
  html.hidden = !html.hidden;
  find("article").hidden = !html.hidden;
  e.target.textContent = html.hidden ? "Show HTML" : "Show message";
};
source.oninput = update;
select(0);
const promptText = find("#agent");
promptText.textContent = promptText.textContent.trim().replace(/\s+/g, " ");
const managers = document.querySelectorAll("[data-prefix]");
const command = find("#command");
const tool = command.querySelector(".tool");
const verb = command.querySelector(".verb");
const copyCommand = find('[data-copy="command"]');
for (const manager of managers) {
  manager.onclick = () => {
    for (const option of managers)
      option.setAttribute("aria-pressed", String(option === manager));
    [tool.textContent, verb.textContent] = manager.dataset.prefix.split(" ");
    copyCommand.textContent = "Copy command";
  };
}
for (const button of document.querySelectorAll("[data-copy]")) {
  button.setAttribute("aria-live", "polite");
  const label = button.textContent;
  let timer;
  button.onclick = async () => {
    const text = document.getElementById(button.dataset.copy).textContent;
    try {
      await navigator.clipboard.writeText(text);
      if (text !== document.getElementById(button.dataset.copy).textContent)
        return;
      button.textContent =
        button.dataset.copy === "agent" ? "Prompt copied" : "Copied";
      clearTimeout(timer);
      timer = setTimeout(() => (button.textContent = label), 1600);
    } catch {
      prompt(label, text);
    }
  };
}
