import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

const network = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "WebTransport"];

export default tseslint.config(
  { ignores: ["dist/", "release/", "node_modules/", "test-results/", "playwright-report/", "examples/"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      // Stored values are untrusted: never turn them into markup or code.
      "no-restricted-syntax": [
        "error",
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Render text." },
        // The inspected page is only read.
        {
          selector: "MemberExpression[property.name=/^(setItem|removeItem|deleteDatabase|createObjectStore|cookie|cookieStore)$/]",
          message: "The extension only reads, and never reads cookies.",
        },
      ],
      "no-restricted-properties": [
        "error",
        { property: "innerHTML", message: "Render text." },
        { property: "sendBeacon", message: "No network access." },
      ],
      "no-restricted-globals": ["error", ...network.map((name) => ({ name, message: "No network access." }))],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
    },
  },
);
