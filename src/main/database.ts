import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import { defaultPreferences, defaultWallpaper, localDate } from '../shared/domain';
export class Store {
  private constructor(
    public db: Database,
    public file: string,
  ) {}
  static async open(file: string, wasm?: string): Promise<Store> {
    const SQL = await initSqlJs(wasm ? { locateFile: () => wasm } : undefined);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = fs.existsSync(file) ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database();
    const store = new Store(db, file);
    try {
      const check = db.exec('PRAGMA integrity_check');
      if (check[0]?.values[0]?.[0] !== 'ok') throw new Error('Integrity check failed');
      store.migrate();
      return store;
    } catch (e) {
      db.close();
      throw new Error(
        `Database could not be opened. Your data has not been replaced. Restore a backup or inspect ${file}. ${String(e)}`,
      );
    }
  }
  run(sql: string, params: SqlValue[] = []) {
    this.db.run(sql, params);
  }
  rows<T>(sql: string, params: SqlValue[] = []): T[] {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const out: T[] = [];
      while (stmt.step()) out.push(stmt.getAsObject() as T);
      return out;
    } finally {
      stmt.free();
    }
  }
  transaction<T>(fn: () => T): T {
    this.db.run('BEGIN IMMEDIATE');
    let result: T;
    try {
      result = fn();
      this.db.run('COMMIT');
    } catch (e) {
      this.db.run('ROLLBACK');
      throw e;
    }
    try {
      this.flush();
    } catch (e) {
      // restore in-memory state to the last committed disk image when persistence fails
      if (fs.existsSync(this.file)) {
        const SQL = this.db.constructor as new (data: Uint8Array) => Database;
        this.db.close();
        this.db = new SQL(fs.readFileSync(this.file));
        this.db.run('PRAGMA foreign_keys=ON');
      }
      throw e;
    }
    return result;
  }
  flush() {
    const temp = this.file + '.tmp';
    const data = this.db.export();
    const fd = fs.openSync(temp, 'w', 0o600);
    try {
      fs.writeFileSync(fd, data);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.previous');
    fs.renameSync(temp, this.file);
  }
  get<T>(table: 'preferences' | 'wallpaper_settings' | 'metadata', key: string, fallback: T): T {
    const row = this.rows<{ value: string }>(`SELECT value FROM ${table} WHERE key=?`, [key])[0];
    return row ? (JSON.parse(row.value) as T) : fallback;
  }
  put(table: 'preferences' | 'wallpaper_settings' | 'metadata', key: string, value: unknown) {
    this.run(
      `INSERT INTO ${table}(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
      [key, JSON.stringify(value)],
    );
  }
  private migrate() {
    this.db.run('PRAGMA foreign_keys=ON');
    const version = Number(
      this.rows<{ user_version: number }>('PRAGMA user_version')[0].user_version,
    );
    if (version > 2) throw new Error('Database belongs to a newer application version');
    if (version === 0)
      this.transaction(() => {
        this.db
          .run(`CREATE TABLE goals(id TEXT PRIMARY KEY,title TEXT NOT NULL,description TEXT NOT NULL,category TEXT NOT NULL,startDate TEXT NOT NULL,deadline TEXT NOT NULL,target REAL NOT NULL CHECK(target>0),current REAL NOT NULL CHECK(current>=0),unit TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('active','completed','paused')),createdAt REAL NOT NULL);
      CREATE TABLE milestones(id TEXT PRIMARY KEY,goalId TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,title TEXT NOT NULL,completed INTEGER NOT NULL CHECK(completed IN (0,1)));
      CREATE TABLE tasks(id TEXT PRIMARY KEY,title TEXT NOT NULL,description TEXT NOT NULL,date TEXT NOT NULL,start TEXT,end TEXT,deadline TEXT,priority TEXT NOT NULL,completed INTEGER NOT NULL CHECK(completed IN (0,1)),goalId TEXT REFERENCES goals(id) ON DELETE SET NULL,recurring INTEGER NOT NULL,seriesId TEXT,createdAt REAL NOT NULL);
      CREATE INDEX tasks_date ON tasks(date);CREATE INDEX tasks_goal ON tasks(goalId);CREATE UNIQUE INDEX tasks_series ON tasks(seriesId,date) WHERE seriesId IS NOT NULL;
      CREATE TABLE sessions(id TEXT PRIMARY KEY,taskId TEXT REFERENCES tasks(id) ON DELETE SET NULL,goalId TEXT REFERENCES goals(id) ON DELETE SET NULL,kind TEXT NOT NULL,status TEXT NOT NULL,durationMs REAL NOT NULL CHECK(durationMs>0),remainingMs REAL NOT NULL CHECK(remainingMs>=0),deadline REAL,startedAt REAL NOT NULL,endedAt REAL);
      CREATE INDEX sessions_ended ON sessions(endedAt);CREATE UNIQUE INDEX one_active_session ON sessions((1)) WHERE status IN ('running','paused');
      CREATE TABLE daily_progress(date TEXT PRIMARY KEY,total INTEGER NOT NULL,completed INTEGER NOT NULL,minutes REAL NOT NULL,sessions INTEGER NOT NULL,percent REAL NOT NULL,taskTarget INTEGER NOT NULL,focusTarget INTEGER NOT NULL);
      CREATE TABLE preferences(key TEXT PRIMARY KEY,value TEXT NOT NULL);CREATE TABLE wallpaper_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
      PRAGMA user_version=1;`);
        this.put('preferences', 'settings', defaultPreferences);
        this.put('wallpaper_settings', 'settings', defaultWallpaper);
        this.put('metadata', 'trackingStart', localDate());
      });
    if (version < 2)
      this.transaction(() => {
        this.db
          .run(`CREATE TABLE notes(id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL, pinned INTEGER NOT NULL CHECK(pinned IN (0,1)), createdAt REAL NOT NULL, updatedAt REAL NOT NULL);
      CREATE INDEX notes_updated ON notes(pinned DESC, updatedAt DESC);
      CREATE TABLE conversations(id TEXT PRIMARY KEY, title TEXT NOT NULL, createdAt REAL NOT NULL, updatedAt REAL NOT NULL);
      CREATE INDEX conversations_updated ON conversations(updatedAt DESC);
      CREATE TABLE chat_messages(id TEXT PRIMARY KEY, conversationId TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK(role IN ('user','assistant')), content TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('complete','streaming','cancelled','interrupted','error')), error TEXT, noteTitle TEXT, noteContent TEXT, createdAt REAL NOT NULL);
      CREATE INDEX messages_conversation ON chat_messages(conversationId, createdAt);
      PRAGMA user_version=2;`);
      });
  }
  close() {
    this.db.close();
  }
}
