/**
 * The pages of `docs/` that the site shows. Everything else stays on GitHub: working notes in `docs/development`,
 * and the pages on the reference study, whose main numbers are on /benchmarks/ with their limits.
 */
export type Maturity = "Core" | "Optional" | "Experimental" | "Not yet tested";

export interface DocPage {
  slug: string;
  group: string;
  maturity?: Maturity;
}

export const GROUPS = ["Use mofsift", "The stages", "Judge the numbers", "Experimental parts", "Reference"] as const;

export const PAGES: DocPage[] = [
  { slug: "install", group: "Use mofsift" },
  { slug: "python", group: "Use mofsift" },
  { slug: "cli", group: "Use mofsift" },
  { slug: "tutorial", group: "Use mofsift" },
  { slug: "running", group: "Use mofsift" },
  { slug: "troubleshooting", group: "Use mofsift" },
  { slug: "generate-and-qc", group: "The stages", maturity: "Core" },
  { slug: "dimensionality", group: "The stages", maturity: "Core" },
  { slug: "describe", group: "The stages", maturity: "Optional" },
  { slug: "relax", group: "The stages", maturity: "Optional" },
  { slug: "export", group: "The stages", maturity: "Core" },
  { slug: "reproducibility", group: "The stages", maturity: "Core" },
  { slug: "validation", group: "Judge the numbers" },
  { slug: "limitations", group: "Judge the numbers" },
  { slug: "electronic-descriptors", group: "Judge the numbers" },
  { slug: "score", group: "Experimental parts", maturity: "Experimental" },
  { slug: "chemistry", group: "Experimental parts", maturity: "Experimental" },
  { slug: "machine-learning", group: "Experimental parts", maturity: "Experimental" },
  { slug: "candidate-selection", group: "Experimental parts", maturity: "Experimental" },
  { slug: "dft", group: "Experimental parts", maturity: "Experimental" },
  { slug: "campaigns", group: "Experimental parts", maturity: "Experimental" },
  { slug: "columns", group: "Reference" },
  { slug: "config", group: "Reference" },
  { slug: "migration", group: "Reference" },
];
