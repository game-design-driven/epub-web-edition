import { defineApps, site } from "kitshn";

// Two static sites on place-edge (Cloudflare R2): no Worker code runs, so they are site() apps, not cfApp.

// The Eli Raz edition. The "book" job of .github/workflows/kitshn.yml runs books/eli-raz/scripts/check.py
// and passes this folder as an artifact.
const book = site({
  output: "books/eli-raz/dist/release/web",
  hostname: "eli-raz",
  // A public preview per pull request, like the live site.
  previews: { suggest: { wires: [{ who: "everyone", level: "view" }] } },
});

// The synthetic sample edition. The key "app" keeps the card and address of the former one-app recipe (K-804).
// Deploy after the book, so the live book never waits for the sample (the CLI otherwise sorts apps by key).
const app = site({
  // The runner has no uv. Each tool declares Python 3.15 and pinned dependencies in its PEP 723 header.
  build:
    "curl -LsSf https://astral.sh/uv/0.13.6/install.sh | sh && ~/.local/bin/uv run tools/build_epub.py && ~/.local/bin/uv run tools/build_web.py",
  output: "dist/web",
  hostname: true,
  needs: [book],
});

export default defineApps({ app, book });
