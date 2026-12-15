// Lets the tests import server modules guarded by `import "server-only"`.
// (That package deliberately throws outside a React Server Components build.)
import { registerHooks } from "node:module";

const empty = new URL("./empty.cjs", import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: empty, format: "commonjs", shortCircuit: true };
    return next(specifier, context);
  },
});
