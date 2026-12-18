/**
 * Synchronous bridge to PostgreSQL.
 * The rest of the server uses a synchronous DB API (node:sqlite). To keep that API unchanged,
 * queries are executed by a dedicated worker thread that owns a single pg connection, and the
 * main thread blocks on a shared flag until the result is posted back.
 */
import { Worker, MessageChannel, receiveMessageOnPort, type MessagePort } from "node:worker_threads";

const WORKER_SOURCE = String.raw`
const { parentPort, workerData } = require("node:worker_threads");
const { Client, types } = require("pg");
// int8 (COUNT, SUM) and numeric come back as strings by default; return numbers like SQLite does.
types.setTypeParser(20, (v) => Number(v));
types.setTypeParser(1700, (v) => Number(v));
const port = workerData.port;
const flag = new Int32Array(workerData.sab);
const client = new Client({ connectionString: workerData.connectionString, ssl: workerData.ssl });
let connected = false;

async function handle(msg) {
  try {
    if (!connected) {
      await client.connect();
      connected = true;
    }
    if (msg.kind === "close") {
      await client.end();
      return { ok: true };
    }
    const res = await client.query(msg.text, msg.params);
    const results = Array.isArray(res) ? res : [res];
    const last = results[results.length - 1] || { rows: [], rowCount: 0 };
    return { ok: true, rows: last.rows || [], rowCount: last.rowCount || 0 };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err), code: err && err.code };
  }
}

let chain = Promise.resolve();
port.on("message", (msg) => {
  chain = chain.then(async () => {
    const result = await handle(msg);
    port.postMessage(result);
    Atomics.store(flag, 0, 1);
    Atomics.notify(flag, 0);
  });
});
port.postMessage({ ok: true, ready: true });
Atomics.store(flag, 0, 1);
Atomics.notify(flag, 0);
`;

export interface PgResult {
  rows: Array<Record<string, unknown>>;
  rowCount: number;
}

export class PgSync {
  private worker: Worker;
  private port: MessagePort;
  private flag: Int32Array;

  constructor(connectionString: string) {
    const { port1, port2 } = new MessageChannel();
    const sab = new SharedArrayBuffer(4);
    this.flag = new Int32Array(sab);
    this.port = port1;
    const isLocal = /@(localhost|127.0.0.1|[::1])[:/]/.test(connectionString);
    const wantsSsl = /sslmode=require/.test(connectionString);
    const ssl = isLocal ? false : wantsSsl || /.render.com/.test(connectionString) ? { rejectUnauthorized: false } : false;
    this.worker = new Worker(WORKER_SOURCE, {
      eval: true,
      workerData: { port: port2, sab, connectionString, ssl },
      transferList: [port2]
    });
    this.worker.unref();
    const ready = this.wait();
    if (!ready.ok) throw new Error("PostgreSQL worker failed to start");
  }

  private wait(): { ok: boolean; rows?: Array<Record<string, unknown>>; rowCount?: number; error?: string } {
    // Wait until the worker signals completion.
    while (Atomics.load(this.flag, 0) === 0) {
      Atomics.wait(this.flag, 0, 0, 1000);
    }
    let msg = receiveMessageOnPort(this.port);
    while (!msg) msg = receiveMessageOnPort(this.port);
    return msg.message;
  }

  query(text: string, params: unknown[] = []): PgResult {
    Atomics.store(this.flag, 0, 0);
    this.port.postMessage({ kind: "query", text, params });
    const res = this.wait();
    if (!res.ok) throw new Error(`PostgreSQL error: ${res.error} | SQL: ${text.slice(0, 300)}`);
    return { rows: res.rows ?? [], rowCount: res.rowCount ?? 0 };
  }
}
