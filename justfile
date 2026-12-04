# Task runner for the site. Recipes wrap the pnpm scripts in package.json, which stay the source of
# truth; see README.md for what each one does.

set positional-arguments

# List the recipes
default:
    @just --list --unsorted

# Install dependencies and the Chromium that Mermaid and the browser tests need
setup:
    pnpm install
    pnpm exec playwright install chromium

# Dev server with hot reload on http://localhost:4321 (search needs `just serve`)
dev:
    pnpm dev

# Static build into dist/, plus the Pagefind search index
build:
    pnpm build

# Serve the existing build, with working search
preview:
    pnpm preview

# Build, then serve it
serve: build preview

# Type-check .ts and .astro files
typecheck:
    pnpm check

# Check internal links, quiz references, entity ids and fact keys
validate:
    pnpm validate

# Unit tests (Vitest); extra arguments go to vitest, e.g. `just test src/lib`
test *args:
    pnpm exec vitest run "$@"

# Unit tests in watch mode
test-watch *args:
    pnpm exec vitest "$@"

# Build, then run the browser tests (Playwright)
e2e: build e2e-only

# Browser tests against the existing build; e.g. `just e2e-only -g "quiz"`
e2e-only *args:
    pnpm exec playwright test "$@"

# Open the last Playwright HTML report
e2e-report:
    pnpm exec playwright show-report

# Biome (formatting and lint), then type-check and validate content
lint: typecheck validate
    pnpm lint

# Format with Biome and apply its safe fixes
fmt:
    pnpm fmt

# Run `just setup` first on a fresh clone.
[doc("The full gate, in CI's order: types, content, unit tests, build, browser tests")]
check: lint test e2e

# Regenerate REVIEW.md, the facts and links awaiting review
review:
    pnpm review

# Names: geo, elections, election-history, money, premiers, population, treaties, demographics,
# portraits (the data:* scripts in package.json).
[doc("Re-download one dataset into src/data, e.g. `just generate geo`")]
generate name:
    pnpm data:{{name}}

# Re-download the grounding corpus; e.g. `just grounding --only wikidata,flags`
grounding *args:
    pnpm grounding "$@"

# Remove build output and test reports
clean:
    rm -rf dist .astro playwright-report test-results
