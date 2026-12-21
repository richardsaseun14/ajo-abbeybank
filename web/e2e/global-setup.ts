import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Empties the test database before the journey, so its users can register again. */
export default function globalSetup() {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  execSync("npm run e2e:reset -w api", { cwd: root, stdio: "inherit" });
}
