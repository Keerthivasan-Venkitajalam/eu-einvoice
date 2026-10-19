import { DatabaseSync } from 'node:sqlite';
import type { DeliveryStatus } from './transport';

export type Channel = 'peppol' | 'anaf' | 'ksef';

export interface InvoiceEvent {
  at: string;
  status: DeliveryStatus;
  detail?: string;
}

export interface StoredInvoice {
  id: string;
  number: string;
  documentType: 'invoice' | 'credit-note';
  sender: string;
  receiver: string;
  createdAt: string;
  transportId: string;
  status: DeliveryStatus;
  history: InvoiceEvent[];
  xml: string;
  /** Where it was sent: Peppol, ANAF (Romania) or KSeF (Poland). Older rows are Peppol. */
  channel?: Channel;
  /** Client-supplied Idempotency-Key, so retried requests don't send twice. */
  idempotencyKey?: string;
}

export interface ListOptions {
  limit?: number;
  /** Return invoices created before this ISO timestamp (pagination cursor). */
  before?: string;
  status?: DeliveryStatus;
}

export interface InvoiceStore {
  save(inv: StoredInvoice): void;
  get(id: string): StoredInvoice | undefined;
  byIdempotencyKey(key: string): StoredInvoice | undefined;
  /** Invoices with this invoice number, newest first (to match incoming Invoice Responses). */
  byNumber(number: string): StoredInvoice[];
  addEvent(id: string, event: InvoiceEvent): void;
  list(opts?: ListOptions): StoredInvoice[];
  close(): void;
}

/** For tests and throwaway development servers. */
export class MemoryStore implements InvoiceStore {
  private rows = new Map<string, StoredInvoice>();
  save(inv: StoredInvoice) {
    this.rows.set(inv.id, { ...structuredClone(inv), channel: inv.channel ?? 'peppol' });
  }
  get(id: string) {
    const r = this.rows.get(id);
    return r && structuredClone(r);
  }
  byIdempotencyKey(key: string) {
    for (const r of this.rows.values()) if (r.idempotencyKey === key) return structuredClone(r);
    return undefined;
  }
  byNumber(number: string) {
    return [...this.rows.values()]
      .filter((r) => r.number === number)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => structuredClone(r));
  }
  addEvent(id: string, event: InvoiceEvent) {
    const r = this.rows.get(id);
    if (!r) return;
    r.history.push(event);
    r.status = event.status;
  }
  list({ limit = 50, before, status }: ListOptions = {}) {
    return [...this.rows.values()]
      .filter((r) => (!before || r.createdAt < before) && (!status || r.status === status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((r) => structuredClone(r));
  }
  close() {}
}

/**
 * Durable store on SQLite (Node's built-in driver; no native modules). One
 * file, suitable for a single instance; back it up like any database file.
 */
export class SqliteStore implements InvoiceStore {
  private db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        number TEXT NOT NULL,
        document_type TEXT NOT NULL,
        sender TEXT NOT NULL,
        receiver TEXT NOT NULL,
        created_at TEXT NOT NULL,
        transport_id TEXT NOT NULL,
        status TEXT NOT NULL,
        xml TEXT NOT NULL,
        idempotency_key TEXT UNIQUE
      );
      CREATE INDEX IF NOT EXISTS invoices_created ON invoices (created_at);
      CREATE INDEX IF NOT EXISTS invoices_number ON invoices (number);
      CREATE TABLE IF NOT EXISTS invoice_events (
        invoice_id TEXT NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
        at TEXT NOT NULL,
        status TEXT NOT NULL,
        detail TEXT
      );
      CREATE INDEX IF NOT EXISTS invoice_events_invoice ON invoice_events (invoice_id);
    `);
    // Migration: databases created before clearance channels existed.
    const cols = (this.db.prepare('PRAGMA table_info(invoices)').all() as Array<{ name: string }>).map((c) => c.name);
    if (!cols.includes('channel')) this.db.exec("ALTER TABLE invoices ADD COLUMN channel TEXT NOT NULL DEFAULT 'peppol'");
  }

  save(inv: StoredInvoice) {
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO invoices (id, number, document_type, sender, receiver, created_at, transport_id, status, xml, idempotency_key, channel)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          inv.id,
          inv.number,
          inv.documentType,
          inv.sender,
          inv.receiver,
          inv.createdAt,
          inv.transportId,
          inv.status,
          inv.xml,
          inv.idempotencyKey ?? null,
          inv.channel ?? 'peppol',
        );
      const ev = this.db.prepare('INSERT INTO invoice_events (invoice_id, at, status, detail) VALUES (?, ?, ?, ?)');
      for (const e of inv.history) ev.run(inv.id, e.at, e.status, e.detail ?? null);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  private hydrate(row: Record<string, any> | undefined): StoredInvoice | undefined {
    if (!row) return undefined;
    const history = this.db
      .prepare('SELECT at, status, detail FROM invoice_events WHERE invoice_id = ? ORDER BY rowid')
      .all(row.id)
      .map((e: any) => ({ at: e.at, status: e.status, ...(e.detail ? { detail: e.detail } : {}) }));
    return {
      id: row.id,
      number: row.number,
      documentType: row.document_type,
      sender: row.sender,
      receiver: row.receiver,
      createdAt: row.created_at,
      transportId: row.transport_id,
      status: row.status,
      xml: row.xml,
      channel: row.channel ?? 'peppol',
      history,
      ...(row.idempotency_key ? { idempotencyKey: row.idempotency_key } : {}),
    };
  }

  get(id: string) {
    return this.hydrate(this.db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as any);
  }

  byIdempotencyKey(key: string) {
    return this.hydrate(this.db.prepare('SELECT * FROM invoices WHERE idempotency_key = ?').get(key) as any);
  }

  byNumber(number: string) {
    return (this.db.prepare('SELECT * FROM invoices WHERE number = ? ORDER BY created_at DESC LIMIT 20').all(number) as any[]).map((r) => this.hydrate(r)!);
  }

  addEvent(id: string, event: InvoiceEvent) {
    this.db.prepare('INSERT INTO invoice_events (invoice_id, at, status, detail) VALUES (?, ?, ?, ?)').run(id, event.at, event.status, event.detail ?? null);
    this.db.prepare('UPDATE invoices SET status = ? WHERE id = ?').run(event.status, id);
  }

  list({ limit = 50, before, status }: ListOptions = {}) {
    const where: string[] = [];
    const args: string[] = [];
    if (before) {
      where.push('created_at < ?');
      args.push(before);
    }
    if (status) {
      where.push('status = ?');
      args.push(status);
    }
    const rows = this.db
      .prepare(`SELECT * FROM invoices ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT ?`)
      .all(...args, Math.min(Math.max(1, limit), 200)) as any[];
    return rows.map((r) => this.hydrate(r)!);
  }

  close() {
    this.db.close();
  }
}
