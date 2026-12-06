import { spawn, type ChildProcess } from "child_process";
import { existsSync } from "fs";
import path from "path";
import EmbeddedPostgres from "embedded-postgres";

const root = path.resolve(__dirname, "..");
const port = 54329;
const children: ChildProcess[] = [];
let postgres: EmbeddedPostgres | null = null;
let stopping = false;

const services = [
  ["application", "services/application/src/index.ts", "3001"],
  ["examination", "services/examination/src/index.ts", "3002"],
  ["evaluation", "services/evaluation/src/index.ts", "3003"],
  ["results", "services/results/src/index.ts", "3004"],
  ["payment-sim", "simulators/payment/src/index.ts", "4010"],
  ["notify-sim", "simulators/notify/src/index.ts", "4011"],
  ["gateway", "apps/gateway/src/index.ts", "8080"],
  ["allocation-worker", "workers/allocation/src/index.ts", "3101"],
  ["scoring-worker", "workers/scoring/src/index.ts", "3103"],
  ["notification-worker", "workers/notification/src/index.ts", "3104"],
  ["web", "node_modules/vite/bin/vite.js", "5173"],
];

async function main() {
  postgres = new EmbeddedPostgres({
    databaseDir: path.join(root, "data/pg"),
    user: "pariksha",
    password: "pariksha",
    port,
    persistent: true,
  });
  if (!existsSync(path.join(root, "data/pg/PG_VERSION"))) {
    await postgres.initialise();
  }
  await postgres.start();
  for (const name of ["application", "examination", "evaluation", "results", "paymentsim"]) {
    try {
      await postgres.createDatabase(name);
    } catch {
      // Database already exists on a persistent data directory.
    }
  }

  const database = (name: string) => `postgres://pariksha:pariksha@127.0.0.1:${port}/${name}`;
  const env = {
    ...process.env,
    JWT_SECRET: "demo-jwt-secret-change-me",
    INTERNAL_TOKEN: "demo-internal-token",
    PAYMENT_WEBHOOK_SECRET: "demo-webhook-secret",
    ALLOW_TEST_CLOCK: "true",
    OBJECT_STORE: "file",
    OBJECT_STORE_DIR: path.join(root, "data/objects"),
    RABBIT_URL: `file:${path.join(root, "data/broker")}`,
    PUBLIC_WEB_ORIGIN: "http://localhost:5173",
    APPLICATION_URL: "http://127.0.0.1:3001",
    EXAMINATION_URL: "http://127.0.0.1:3002",
    EVALUATION_URL: "http://127.0.0.1:3003",
    RESULTS_URL: "http://127.0.0.1:3004",
    PAYMENT_SIM_URL: "http://127.0.0.1:4010",
    NOTIFY_SIM_URL: "http://127.0.0.1:4011",
    ADMIT_WORKER_URL: "http://127.0.0.1:3102",
    APPLICATION_DATABASE_URL: database("application"),
    DATABASE_URL: database("application"),
  };

  for (const [name, script, servicePort] of services) {
    start(name, script, servicePort, env, false);
  }
  start("admit-card-worker", "workers/admit-card/src/index.ts", "3102", env, true);
  console.log("ParikshaHub local stack");
  console.log("Web: http://localhost:5173");
  console.log("API: http://localhost:8080");
  console.log("Demo password: demo123");
}

function start(name: string, script: string, servicePort: string, baseEnv: NodeJS.ProcessEnv, restart: boolean) {
  const databaseName = name === "payment-sim" ? "paymentsim" : name;
  const env = {
    ...baseEnv,
    PORT: servicePort,
    DATABASE_URL: name === "web" || name === "gateway" || name === "notify-sim" || name.endsWith("worker")
      ? baseEnv.DATABASE_URL
      : `postgres://pariksha:pariksha@127.0.0.1:${port}/${databaseName}`,
  };
  if (name === "examination" || name === "allocation-worker" || name === "admit-card-worker") env.DATABASE_URL = baseEnv.APPLICATION_DATABASE_URL?.replace("/application", "/examination");
  if (name === "evaluation" || name === "scoring-worker") env.DATABASE_URL = baseEnv.APPLICATION_DATABASE_URL?.replace("/application", "/evaluation");
  if (name === "results" || name === "notification-worker") env.DATABASE_URL = baseEnv.APPLICATION_DATABASE_URL?.replace("/application", "/results");
  if (name === "payment-sim") env.DATABASE_URL = baseEnv.APPLICATION_DATABASE_URL?.replace("/application", "/paymentsim");
  const child = name === "web"
    ? spawn(process.execPath, [path.join(root, script), "--host", "127.0.0.1", "--port", "5173"], {
      cwd: path.join(root, "apps/web"),
      env,
      stdio: "inherit",
    })
    : spawn(process.execPath, ["--import", "tsx", path.join(root, script)], {
      env,
      stdio: "inherit",
    });
  children.push(child);
  child.on("exit", (code) => {
    if (stopping) return;
    console.log(`${name} exited with ${code}`);
    if (restart) setTimeout(() => start(name, script, servicePort, baseEnv, true), 400);
  });
}

async function shutdown() {
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  await postgres?.stop();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
