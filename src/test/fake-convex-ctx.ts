import {
  compareValues,
  convexToJson,
  jsonToConvex,
  type JSONValue,
  type Value,
} from "convex/values";
import type { MutationCtx } from "../../convex/_generated/server";
import schema from "../../convex/schema";

type Row = Record<string, unknown> & { _id: string; _creationTime: number };
type SortKey = (Value | undefined)[];

/** A Convex function's own code, to call with `fake.ctx`. */
export type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;

export function handlerOf(fn: unknown): Handler {
  return (fn as { _handler: Handler })._handler;
}

export interface FakeConvexCtx {
  ctx: MutationCtx;
  /** Copies of a table's rows, in insert order. */
  rows: (tableName: string) => Row[];
  /** A copy of one row. */
  get: (id: string) => Row | null;
  /** Sign in as this user, creating their `users` row if it is missing. */
  signIn: (userId: string) => void;
  /** Backdate a row. Convex sets `_creationTime` itself, so `patch` can't. */
  setCreationTime: (id: string, creationTime: number) => void;
  /** Every read so far: a table name per query, `get:<id>` per `db.get`. */
  reads: string[];
  /** Arguments of each `scheduler.runAfter` call. Nothing runs on its own. */
  scheduled: unknown[][];
  deletedStorage: string[];
}

const END_CURSOR = "_end_cursor";

/**
 * A copy as Convex would store or return it: nested `undefined` fields are
 * dropped, and values Convex can't store (a `Date`, a `Map`) throw.
 */
function copyValue<T>(value: T): T {
  return jsonToConvex(convexToJson(value as Value)) as T;
}

function compareKeys(a: SortKey, b: SortKey): number {
  for (let i = 0; i < a.length; i += 1) {
    const order = compareValues(a[i], b[i]);
    if (order !== 0) return order;
  }
  return 0;
}

/** JSON can't hold `undefined`, so each part is wrapped: `[]` means missing. */
function encodeCursor(key: SortKey): string {
  return JSON.stringify(
    key.map((part) => (part === undefined ? [] : [convexToJson(part)])),
  );
}

function decodeCursor(cursor: string): SortKey {
  return (JSON.parse(cursor) as JSONValue[][]).map((part) =>
    part.length === 0 ? undefined : jsonToConvex(part[0]),
  );
}

/** The fields an index sorts by, from `convex/schema.ts`. */
function indexFields(tableName: string, indexName: string): string[] {
  if (indexName === "by_creation_time") return [];
  const tables: Record<
    string,
    (typeof schema.tables)[keyof typeof schema.tables] | undefined
  > = schema.tables;
  const index = tables[tableName]?.[" indexes"]().find(
    (candidate) => candidate.indexDescriptor === indexName,
  );
  if (!index) throw new Error(`No index ${indexName} on table ${tableName}`);
  return index.fields;
}

/**
 * In-memory Convex `MutationCtx` for testing functions and `convex/lib`
 * helpers. Like Convex:
 *
 * - Reads return snapshots; a later write doesn't change a row already read.
 * - Queries sort by their index's fields, then creation time, in Convex's value
 *   order (a missing field sorts first). `order("desc")` reverses that.
 * - `unique()` rejects when more than one row matches, and `patch` /
 *   `replace` / `delete` reject when the row is missing.
 *
 * The caller is signed out until `signIn("users:…")`.
 *
 * Unlike Convex, it doesn't validate `args`, `returns` or rows against the
 * schema, a throwing mutation keeps its earlier writes, creation times count
 * 1, 2, 3…, and there is no `withSearchIndex`.
 */
export function createFakeConvexCtx(): FakeConvexCtx {
  const tables = new Map<string, Map<string, Row>>();
  const reads: string[] = [];
  const scheduled: unknown[][] = [];
  let nextId = 1;

  const table = (name: string): Map<string, Row> => {
    let map = tables.get(name);
    if (!map) {
      map = new Map<string, Row>();
      tables.set(name, map);
    }
    return map;
  };

  const tableOf = (id: string): string => id.split(":")[0] ?? "";

  const missing = (id: string) => new Error(`Missing document ${id}`);

  const copyOf = (id: string): Row | null => {
    const row = table(tableOf(id)).get(id);
    return row ? copyValue(row) : null;
  };

  const db = {
    normalizeId: (name: string, id: string) =>
      id.startsWith(`${name}:`) ? id : null,
    get: (id: string) => {
      reads.push(`get:${id}`);
      return Promise.resolve(copyOf(id));
    },
    insert: (name: string, doc: Record<string, unknown>) => {
      const id = nextId++;
      const _id = `${name}:${id}`;
      table(name).set(_id, { ...copyValue(doc), _id, _creationTime: id });
      return Promise.resolve(_id);
    },
    patch: (id: string, patch: Record<string, unknown>) => {
      const row = table(tableOf(id)).get(id);
      if (!row) return Promise.reject(missing(id));
      Object.assign(row, copyValue(patch));
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) delete row[key];
      }
      return Promise.resolve();
    },
    replace: (id: string, doc: Record<string, unknown>) => {
      const row = table(tableOf(id)).get(id);
      if (!row) return Promise.reject(missing(id));
      const { _id, _creationTime } = row;
      table(tableOf(id)).set(id, { ...copyValue(doc), _id, _creationTime });
      return Promise.resolve();
    },
    delete: (id: string) =>
      table(tableOf(id)).delete(id)
        ? Promise.resolve()
        : Promise.reject(missing(id)),
    query: (name: string) => {
      reads.push(name);
      const filters: Array<(row: Row) => boolean> = [];
      let sortFields: string[] = [];
      let direction = 1;

      const compareField =
        (accepts: (order: number) => boolean) =>
        (field: string, value: unknown) => {
          filters.push((row) =>
            accepts(compareValues(row[field] as Value, value as Value)),
          );
          return range;
        };
      const range = {
        eq: compareField((order) => order === 0),
        gt: compareField((order) => order > 0),
        gte: compareField((order) => order >= 0),
        lt: compareField((order) => order < 0),
        lte: compareField((order) => order <= 0),
      };

      const sortKey = (row: Row): SortKey => [
        ...sortFields.map((field) => row[field] as Value | undefined),
        row._creationTime,
        row._id,
      ];

      const matching = (): Row[] =>
        [...table(name).values()]
          .filter((row) => filters.every((keep) => keep(row)))
          .sort((a, b) => direction * compareKeys(sortKey(a), sortKey(b)))
          .map(copyValue);

      const fieldOf = (expr: unknown): string | null => {
        if (expr === null || typeof expr !== "object" || !("__field" in expr)) {
          return null;
        }
        return typeof expr.__field === "string" ? expr.__field : null;
      };

      const evalExpr = (expr: unknown, row: Row): unknown => {
        if (expr !== null && typeof expr === "object" && "__op" in expr) {
          const op = expr as {
            __op: string;
            left?: unknown;
            right?: unknown;
            args?: unknown[];
          };
          if (op.__op === "eq")
            return evalExpr(op.left, row) === evalExpr(op.right, row);
          if (op.__op === "neq")
            return evalExpr(op.left, row) !== evalExpr(op.right, row);
          if (op.__op === "and")
            return (op.args ?? []).every((arg) => evalExpr(arg, row));
          if (op.__op === "or")
            return (op.args ?? []).some((arg) => evalExpr(arg, row));
        }
        const field = fieldOf(expr);
        if (field !== null) return row[field];
        return expr;
      };

      const filterQ = {
        field: (field: string) => ({ __field: field }),
        eq: (left: unknown, right: unknown) => ({
          __op: "eq",
          left,
          right,
        }),
        neq: (left: unknown, right: unknown) => ({
          __op: "neq",
          left,
          right,
        }),
        and: (...args: unknown[]) => ({ __op: "and", args }),
        or: (...args: unknown[]) => ({ __op: "or", args }),
      };

      const chain = {
        withIndex: (index: string, build?: (q: typeof range) => unknown) => {
          sortFields = indexFields(name, index);
          build?.(range);
          return chain;
        },
        order: (order: "asc" | "desc") => {
          direction = order === "desc" ? -1 : 1;
          return chain;
        },
        filter: (build: (q: typeof filterQ) => unknown) => {
          const expr = build(filterQ);
          filters.push((row) => evalExpr(expr, row) === true);
          return chain;
        },
        first: () => Promise.resolve(matching()[0] ?? null),
        unique: () => {
          const list = matching();
          if (list.length > 1) {
            return Promise.reject(
              new Error(`unique() matched ${list.length} rows in ${name}`),
            );
          }
          return Promise.resolve(list[0] ?? null);
        },
        take: (count: number) => Promise.resolve(matching().slice(0, count)),
        collect: () => Promise.resolve(matching()),
        paginate: (opts: { numItems: number; cursor: string | null }) => {
          const { cursor } = opts;
          let rest = cursor === END_CURSOR ? [] : matching();
          if (cursor !== null && cursor !== END_CURSOR) {
            const after = decodeCursor(cursor);
            rest = rest.filter(
              (row) => direction * compareKeys(sortKey(row), after) > 0,
            );
          }
          const page = rest.slice(0, opts.numItems);
          const last = page[page.length - 1];
          const isDone = rest.length <= opts.numItems;
          return Promise.resolve({
            page,
            isDone,
            continueCursor:
              isDone || !last ? END_CURSOR : encodeCursor(sortKey(last)),
          });
        },
        async *[Symbol.asyncIterator]() {
          yield* await Promise.resolve(matching());
        },
      };
      return chain;
    },
  };

  const scheduler = {
    runAfter: (...args: unknown[]) => {
      scheduled.push(args);
      return Promise.resolve();
    },
  };

  const deletedStorage: string[] = [];
  const storage = {
    delete: (id: string) => {
      deletedStorage.push(id);
      return Promise.resolve();
    },
  };

  let signedInAs: string | null = null;
  const auth = {
    getUserIdentity: () =>
      Promise.resolve(signedInAs && { subject: `${signedInAs}|session` }),
  };

  return {
    ctx: { auth, db, scheduler, storage } as unknown as MutationCtx,
    rows: (name: string) => [...table(name).values()].map(copyValue),
    get: copyOf,
    signIn: (userId: string) => {
      signedInAs = userId;
      const users = table("users");
      if (!users.has(userId)) {
        users.set(userId, { _id: userId, _creationTime: 0 });
      }
    },
    setCreationTime: (id, creationTime) => {
      const row = table(tableOf(id)).get(id);
      if (!row) throw missing(id);
      row._creationTime = creationTime;
    },
    reads,
    scheduled,
    deletedStorage,
  };
}
