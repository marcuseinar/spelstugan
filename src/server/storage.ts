/** Whether anything was ever stored here. Asking for an object that doesn't exist gives you an empty one. */
export const exists = (storage: DurableObjectStorage): boolean => storage.kv.get('schema') !== undefined;

/** Migrations are applied in order, once each. Add to the end; never edit one that has shipped. */
export function migrate(storage: DurableObjectStorage, migrations: readonly string[]): void {
  const done = storage.kv.get<number>('schema') ?? 0;
  if (done === migrations.length) return;
  storage.transactionSync(() => {
    for (const migration of migrations.slice(done)) storage.sql.exec(migration);
    storage.kv.put('schema', migrations.length);
  });
}
