/** Limits for everything that comes from a page or a file. Both are untrusted. */
export const LIMITS = {
  /** Length of a snapshot file, in characters. */
  fileLength: 20_000_000,
  /** Brackets inside brackets in a snapshot file, checked before it is parsed. */
  fileNesting: 160,
  /** Objects and arrays inside a stored value. */
  depth: 32,
  /** Values in one snapshot, counting every member of an object. */
  nodes: 50_000,
  /** Keys in one storage area, or databases. */
  entries: 2_000,
  /** Object stores in a database, or indexes in an object store. */
  stores: 200,
  /** Length of one stored value. */
  valueLength: 1_000_000,
  /** Length of all stored values together. */
  totalLength: 4_000_000,
  /** Length of a key or another name. */
  nameLength: 512,
  labelLength: 80,
  /** Time for reading one database. */
  databaseMs: 3_000,
  /** Time for a whole capture. */
  captureMs: 30_000,
} as const;
