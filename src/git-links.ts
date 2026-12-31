import type { Element, Root } from "hast";
import { visit } from "unist-util-visit";

const hosts = new Set([
  "github.com",
  "gitlab.com",
  "bitbucket.org",
  "codeberg.org",
]);
function short(ref: string) {
  return /^[0-9a-f]{40}$/i.test(ref) ? ref.slice(0, 7) : ref;
}

function part(kind: string, value: string): Element {
  return {
    type: "element",
    tagName: "span",
    properties: { className: ["git-" + kind] },
    children: [{ type: "text", value }],
  };
}

function label(href: string): Element[] | undefined {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return;
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash
  )
    return;
  const host = url.hostname;
  if (!hosts.has(host) && !/^(?:git|github|gitlab)\.[^.]+\..+$/i.test(host))
    return;
  const [, owner, repo, ...path] = url.pathname.replace(/\/$/, "").split("/");
  if (!owner || !repo) return;
  const prefix = host === "github.com" ? "" : host + ":";
  const base = part("repo", prefix + owner + "/" + repo);
  if (!path.length) return [base];
  if (path[0] === "-") path.shift();
  const [kind, ref, ...tail] = path;
  if (!ref) return;
  if (["tree", "blob", "src"].includes(kind) && tail.length)
    return [
      base,
      part("file", ":" + tail.join("/")),
      part("ref", "@" + short(ref)),
    ];
  if (kind === "compare") {
    const match = /^(.+?)(\.{2,3})(.+)$/.exec(path.slice(1).join("/"));
    if (match)
      return [
        base,
        part("ref", "@" + short(match[1]) + match[2] + short(match[3])),
      ];
  }
  if (tail.length) return;
  if (["commit", "commits"].includes(kind) && /^[\da-f]+$/i.test(ref))
    return [base, part("ref", "@" + short(ref))];
  if (
    ["issues", "pull", "pull-requests", "merge_requests"].includes(kind) &&
    /^\d+$/.test(ref)
  )
    return [base, part("number", "#" + ref)];
}

/** Shorten bare Git links without changing destinations or custom labels. */
export function rehypeGitLinks() {
  return (tree: Root) => {
    visit(tree, "element", (node) => {
      if (node.tagName !== "a" || node.children.length !== 1) return;
      const child = node.children[0];
      const { href, className } = node.properties;
      if (
        child.type !== "text" ||
        typeof href !== "string" ||
        child.value !== href
      )
        return;
      const parts = label(href);
      if (!parts) return;
      node.children = parts;
      node.properties.className = [
        ...(Array.isArray(className)
          ? className
          : typeof className === "string"
            ? [className]
            : []),
        "git-link",
      ];
    });
  };
}
