import { defineConfig } from "vite";

// Every page is its own HTML file. Add new case studies here.
export default defineConfig({
  build: {
    rollupOptions: {
      input: ["index.html", "work/arxiv-search.html", "work/betting-agents.html", "work/legal-search.html", "work/retro-stock-predictor.html", "work/ufc-styles.html"],
    },
  },
});
