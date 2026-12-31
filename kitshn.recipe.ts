import { defineApps, site } from "kitshn";

// Two static sites on place-edge (Cloudflare R2): no Worker code runs, so they are site() apps, not cfApp.

// The Eli Raz edition. The "book" job of .github/workflows/kitshn.yml runs books/eli-raz/scripts/check.py
// and passes this folder as an artifact.
const book = site({
  // The card that holds the address. kitshn lost its link to this repo when the card became a site (2026-12-12), so it
  // cannot find it by repo and key. The repo needs a control Wire on this card.
  card: "app-epub-web-edition-1468426384-book-prod",
  output: "books/eli-raz/dist/release/web",
  hostname: "eli-raz",
  // A public preview per pull request, like the live site.
  previews: { suggest: { wires: [{ who: "everyone", level: "view" }] } },
});

// The synthetic sample edition. The key "app" keeps the card and address of the former one-app recipe (K-804).
// Deploy after the book, so the live book never waits for the sample (the CLI otherwise sorts apps by key).
const app = site({
  card: "app-epub-web-edition-1468426384-prod",
  // The runner has no uv. Each tool declares Python 3.15 and pinned dependencies in its PEP 723 header.
  build:
    "curl -LsSf https://astral.sh/uv/0.13.6/install.sh | sh && ~/.local/bin/uv run tools/build_epub.py && ~/.local/bin/uv run tools/build_web.py",
  output: "dist/web",
  hostname: true,
  needs: [book],
});

export default defineApps({ app, book });
