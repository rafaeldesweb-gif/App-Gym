import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createPool, type PoolConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { ensureEditorialBaseCards, seedFitnessState, seedState, type State } from './model.ts';
import { applyProjection, currentUsers } from './mysql-projection.ts';

const schemaVersion = 1;

type StoredState = { schema_version: number; is_demo: number; payload: string | State };

export type Store = {
  read(): Promise<State>;
  mutate<T>(mutation: (state: State) => T): Promise<T>;
  reconcileUser(userId: string): Promise<void>;
  close(): Promise<void>;
};

export type StoreOptions = { mysqlUrl?: string; dataPath: string; demo: boolean };

export function deferredStore(ready: Promise<Store>): Store {
  return {
    read: () => ready.then(store => store.read()),
    mutate: mutation => ready.then(store => store.mutate(mutation)),
    reconcileUser: userId => ready.then(store => store.reconcileUser(userId)),
    close: () => ready.then(store => store.close()),
  };
}

function fromStorage(row: StoredState | undefined, demo: boolean): State {
  if (!row || row.schema_version !== schemaVersion) {
    throw new Error('La versión de datos no coincide con esta versión de App-Gym.');
  }
  const state = typeof row.payload === 'string' ? JSON.parse(row.payload) as State : row.payload;
  if (row.is_demo !== Number(demo) || state.demo !== demo) {
    throw new Error('La base de datos configurada pertenece a otro modo de App-Gym.');
  }
  // Estados creados antes de la agenda de personal no contienen esta colección.
  // Se normaliza al leer para que sigan siendo compatibles sin perder datos.
  if (!Array.isArray(state.staffSchedules)) state.staffSchedules = [];
  if (!Array.isArray(state.demoRevokedSessions)) state.demoRevokedSessions = [];
  if (!Array.isArray(state.appActivity)) state.appActivity = [];
  if (!Array.isArray(state.accessCredentials)) state.accessCredentials = [];
  if (!Array.isArray(state.accessEvents)) state.accessEvents = [];
  if (!Array.isArray(state.attendance)) state.attendance = [];
  if (!Array.isArray(state.messages)) state.messages = [];
  state.messages = state.messages.map(message => ({ ...message, delivered: message.delivered ?? message.read }));
  for (const site of state.sites) if (!site.theme || !['void-purple','gym-green','azul-neon','ambar-fuego'].includes(site.theme)) site.theme = 'void-purple';
  if (!state.fitness?.library) state.fitness = seedFitnessState();
  if (!Array.isArray(state.fitnessAssignments)) state.fitnessAssignments = [];
  for (const site of state.sites) ensureEditorialBaseCards(site);
  state.routines = state.routines.map(routine => ({
    ...routine,
    days: Number.isInteger(routine.days) && routine.days >= 1 && routine.days <= 7 ? routine.days : 1,
  }));
  return state;
}

function applyMutation<T>(state: State, mutation: (state: State) => T): T {
  const value = mutation(state);
  if (value && typeof (value as { then?: unknown }).then === 'function') {
    throw new Error('Las operaciones dentro de una transacción deben ser síncronas.');
  }
  return value;
}

function sqliteStore({dataPath, demo}: StoreOptions): Store {
  if (!demo) throw new Error('La operación fuera de la demostración requiere MySQL o MariaDB.');
  if (dataPath !== ':memory:') mkdirSync(dirname(dataPath), { recursive: true });
  const database = new DatabaseSync(dataPath);
  try {
    database.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS app_gym_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        schema_version INTEGER NOT NULL,
        is_demo INTEGER NOT NULL CHECK (is_demo IN (0, 1)),
        payload TEXT NOT NULL CHECK (json_valid(payload))
      ) STRICT;
    `);
    const select = database.prepare('SELECT schema_version, is_demo, payload FROM app_gym_state WHERE id = 1');
    const update = database.prepare('UPDATE app_gym_state SET payload = ? WHERE id = 1');
    database.prepare('INSERT OR IGNORE INTO app_gym_state VALUES (1, ?, ?, ?)')
      .run(schemaVersion, Number(demo), JSON.stringify(seedState(demo)));

    // El blob se convierte a objeto una sola vez: fromStorage solo se ejecuta
    // al cargar. Antes cada petición repetía JSON.parse del estado completo.
    // Las lecturas devuelven la copia en memoria y las escrituras trabajan
    // sobre una instantánea, de modo que quien haya leído el estado conserva
    // sus valores aunque otra petición escriba mientras tanto.
    let cached: State | undefined;
    const load = (): State => {
      if (!cached) cached = fromStorage(select.get() as StoredState | undefined, demo);
      return cached;
    };
    load();
    return {
      async read() { return load(); },
      async mutate<T>(mutation: (state: State) => T) {
        database.exec('BEGIN IMMEDIATE');
        try {
          const state = structuredClone(load());
          const value = applyMutation(state, mutation);
          update.run(JSON.stringify(state));
          database.exec('COMMIT');
          cached = state;
          return value;
        } catch (error) {
          try { database.exec('ROLLBACK'); } catch { /* la transacción ya estaba cerrada */ }
          throw error;
        }
      },
      async reconcileUser(_userId: string) {},
      async close() { cached = undefined; database.close(); },
    };
  } catch (error) {
    database.close();
    throw error;
  }
}

async function mysqlStore(mysqlUrl: string, demo: boolean): Promise<Store> {
  const pool = createPool({ uri: mysqlUrl, timezone: 'Z', connectionLimit: 6, connectTimeout: 8000, flags: ['-FOUND_ROWS'] });

  async function transaction<T>(operation: (connection: PoolConnection) => Promise<T>): Promise<T> {
    const connection = await pool.getConnection();
    try {
      await connection.query("SET time_zone = '+00:00'");
      await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await connection.beginTransaction();
      try {
        const result = await operation(connection);
        await connection.commit();
        return result;
      } catch (error) {
        await connection.rollback();
        throw error;
      }
    } finally {
      connection.release();
    }
  }

  async function read(connection: PoolConnection, lock: boolean): Promise<State> {
    const [rows] = lock
      ? await connection.query<(RowDataPacket & StoredState)[]>('SELECT schema_version, is_demo, payload FROM app_gym_state WHERE id = 1 FOR UPDATE')
      : await connection.query<(RowDataPacket & StoredState)[]>('SELECT schema_version, is_demo, payload FROM app_gym_state WHERE id = 1');
    return fromStorage(rows[0], demo);
  }

  try {
    await transaction(async connection => {
      const state = seedState(demo);
      const [insertion] = await connection.execute<ResultSetHeader>(
        `INSERT INTO app_gym_state (id, schema_version, is_demo, payload)
         VALUES (1, ?, ?, ?) ON DUPLICATE KEY UPDATE id = id`,
        [schemaVersion, Number(demo), JSON.stringify(state)],
      );
      if (insertion.affectedRows === 1) await applyProjection(connection, seedState(false), state);
      await read(connection, true);
    });
  } catch (error) {
    await pool.end();
    throw error;
  }

  return {
    read: () => transaction(async connection => {
      const state = await read(connection, false);
      state.users = await currentUsers(connection, state.users);
      return state;
    }),
    mutate: mutation => transaction(async connection => {
      const previous = await read(connection, true);
      const recordedEnabled = new Map(previous.users.map(user => [user.id, user.enabled]));
      previous.users = await currentUsers(connection, previous.users);
      const effectiveEnabled = new Map(previous.users.map(user => [user.id, user.enabled]));
      const state = structuredClone(previous);
      const value = applyMutation(state, mutation);
      await applyProjection(connection, previous, state);
      // Una revocación directa en MySQL tiene efecto inmediato y se puede
      // revertir desde allí. Los cambios ajenos al permiso no lo sobrescriben.
      const users = state.users.map(user => effectiveEnabled.get(user.id) === user.enabled
        ? { ...user, enabled: recordedEnabled.get(user.id) ?? user.enabled } : user);
      await connection.execute('UPDATE app_gym_state SET payload = ? WHERE id = 1', [JSON.stringify({ ...state, users })]);
      return value;
    }),
    reconcileUser: userId => transaction(async connection => {
      const state = await read(connection, true);
      if (!state.users.some(user => user.id === userId)) throw new Error('La cuenta no está configurada en App-Gym.');
      await applyProjection(connection, state, state, new Set([userId]));
    }),
    close: () => pool.end(),
  };
}

export async function createStore(options: StoreOptions): Promise<Store> {
  // La demo siempre debe quedar aislada en SQLite, incluso si el proceso
  // hereda un MYSQL_URL de otro entorno local o de una terminal de despliegue.
  return options.mysqlUrl && !options.demo ? mysqlStore(options.mysqlUrl, options.demo) : sqliteStore(options);
}
