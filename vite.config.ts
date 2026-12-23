import { defineConfig } from "vite";

// Every page is its own HTML file. Add new case studies here.
export default defineConfig({
  build: {
    rollupOptions: {
      input: ["index.html", "work/betting-agents.html", "work/retro-stock-predictor.html"],
    },
  },
});
