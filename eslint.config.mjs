import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: ["convex/_generated/**", ".next/**", "node_modules/**", "next-env.d.ts"] },
];

export default config;
