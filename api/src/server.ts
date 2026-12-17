import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db/client";

const config = loadConfig();
const app = createApp({ ...createDb(config.databaseUrl), config });

app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}`);
});
