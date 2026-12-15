// Local Postgres for tests (PGlite = Postgres compiled to WASM, with btree_gist), on 127.0.0.1:<PORT>.
// Usage: node scripts/test/pglite-server.mjs [port]   then DATABASE_URL=postgres://postgres:postgres@127.0.0.1:<port>/postgres
// Data lives in memory: every start is a fresh, empty database.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const port = Number(process.argv[2] || process.env.PORT || 54329);
const db = await PGlite.create({ extensions: { btree_gist } });
const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 50 });
await server.start();
console.log(`pglite listening on ${port}`);
const stop = async () => { await server.stop(); await db.close(); process.exit(0); };
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
