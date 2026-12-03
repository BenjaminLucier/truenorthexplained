import { defineCollection } from "astro:content";
import { glob, type Loader } from "astro/loaders";
import { z } from "astro/zod";
import { readdirSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { parse } from "yaml";
import * as lucide from "lucide-static";
import { sitePathFromEntry } from "./lib/paths";
import { getEntity, hasEntity } from "./lib/entities";
import { slugFromFile } from "./lib/glossary-terms";

const pages = defineCollection({
  loader: glob({
    base: "./content",
    // Glossary terms are their own collection (below), not pages.
    pattern: ["**/*.en.md", "!glossary/**"],
    generateId: ({ entry }) => sitePathFromEntry(entry),
  }),
  schema: z.object({
    id: z.string(),
    title: z.string(),
    summary: z.string().optional(),
    status: z.enum(["stub", "draft", "reviewed"]),
    order: z.number().optional(),
    // A Lucide icon name (PascalCase), e.g. "Landmark". Used for modules.
    icon: z
      .string()
      .refine((name) => typeof (lucide as Record<string, unknown>)[name] === "string", {
        message: "Not a Lucide icon name",
      })
      .optional(),
    parent: z.string().optional(),
    deep_dives: z.array(z.string()).optional(),
    quiz: z.array(z.string()).optional(),
    // Entity ids this page is the main explanation of (ARCHITECTURE.md, "The semantic layer").
    about: z
      .array(z.string())
      .superRefine((ids, ctx) => {
        ids.forEach((id, i) => {
          try {
            getEntity(id);
          } catch (e) {
            ctx.addIssue({ code: "custom", path: [i], message: (e as Error).message });
          }
        });
      })
      .optional(),
    // Provinces and territories
    type: z.enum(["province", "territory"]).optional(),
    capital: z.string().optional(),
    joined: z.number().optional(),
    // Home page
    hero: z
      .object({
        title: z.string(),
        lede: z.string(),
        primary: z.object({ label: z.string(), href: z.string() }),
        secondary: z.object({ label: z.string(), href: z.string() }),
      })
      .optional(),
    ideas: z.array(z.object({ title: z.string(), text: z.string(), href: z.string() })).optional(),
  }),
});

const question = z.object({
  id: z.string(),
  pages: z.array(z.string()).min(1),
  tags: z.array(z.string()).optional(),
  type: z.enum(["single", "multi", "true-false"]),
  question: z.string(),
  // YAML turns options like `11` into numbers; keep them as text.
  options: z.array(z.union([z.string(), z.number()]).transform(String)).optional(),
  answer: z.union([z.number().int(), z.array(z.number().int()), z.boolean()]),
  explanation: z.string(),
  source: z.string(),
});

/** Loads every question from content/quizzes/*.en.yaml as its own entry. */
function quizLoader(): Loader {
  return {
    name: "quiz-bank",
    load: async ({ store, parseData, generateDigest, logger, watcher }) => {
      const dir = new URL("../content/quizzes/", import.meta.url);
      const load = async () => {
        store.clear();
        const files = (await readdir(dir)).filter((f) => f.endsWith(".en.yaml")).sort();
        for (const file of files) {
          const list = parse(await readFile(new URL(file, dir), "utf8")) ?? [];
          for (const raw of list as Record<string, unknown>[]) {
            const id = String(raw["id"]);
            if (store.has(id)) throw new Error(`Duplicate quiz id "${id}" in ${file}`);
            const data = await parseData({ id, data: { ...raw, file } });
            store.set({ id, data, digest: generateDigest(data) });
          }
        }
        logger.info(`Loaded ${store.keys().length} quiz questions`);
      };
      await load();
      watcher?.add(dir.pathname);
      watcher?.on("change", (path: string) => {
        if (path.startsWith(dir.pathname)) void load();
      });
    },
  };
}

const quizzes = defineCollection({
  loader: quizLoader(),
  schema: question.extend({ file: z.string() }).superRefine((q, ctx) => {
    if (q.type === "true-false" && typeof q.answer !== "boolean")
      ctx.addIssue({ code: "custom", message: "true-false answer must be true or false" });
    if (q.type === "single" && (typeof q.answer !== "number" || !q.options || q.answer >= q.options.length))
      ctx.addIssue({ code: "custom", message: "single answer must index into options" });
    if (q.type === "multi" && (!Array.isArray(q.answer) || !q.options))
      ctx.addIssue({ code: "custom", message: "multi answer must be a list of option indexes" });
  }),
});

/** Site paths of the content pages and generated routes ("learn/crown"), for checking glossary `see` lists. */
let sitePaths: Set<string> | undefined;
function sitePathSet(): Set<string> {
  if (sitePaths) return sitePaths;
  const dir = new URL("../content/", import.meta.url);
  const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(".en.md") && !f.startsWith("glossary/"));
  // The routes src/pages generates without a content file (as in scripts/validate.ts).
  sitePaths = new Set(["", "learn", "tour", "quizzes", "design", ...files.map(sitePathFromEntry).filter((p) => p !== "home")]);
  return sitePaths;
}

const sitePath = z
  .string()
  .regex(/^\/\S*$/, 'a site path like "/learn/crown"')
  .refine((page) => sitePathSet().has(page.replace(/#.*$/, "").replace(/^\/|\/$/g, "")), { message: "No page at this path" })
  .refine((page) => !page.startsWith("/glossary#") || hasEntity(`term:${page.slice("/glossary#".length)}`), { message: "No glossary term with this anchor" });

// One file per glossary term: content/glossary/<slug>.en.md (ARCHITECTURE.md, "Glossary").
// src/lib/glossary-terms.ts parses the same files for the entity registry and `pnpm validate`.
const glossary = defineCollection({
  loader: glob({
    base: "./content/glossary",
    pattern: ["*.en.md"],
    generateId: ({ entry }) => slugFromFile(entry),
  }),
  schema: z
    .object({
      term: z.string().min(1),
      aliases: z.array(z.string().min(1)).optional(),
      // A pure cross-reference: the slug of the term it points to.
      alias_of: z
        .string()
        .refine((slug) => hasEntity(`term:${slug}`), { message: "No glossary term with this slug" })
        .optional(),
      // The pages that explain the term, in order: a site path, or { page, label } when the
      // link text isn't the page's title.
      see: z.array(z.union([sitePath, z.object({ page: sitePath, label: z.string().min(1) }).strict()])).optional(),
    })
    .strict(),
});

export const collections = { pages, quizzes, glossary };
