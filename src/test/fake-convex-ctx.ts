import type { MutationCtx } from "../../convex/_generated/server";

type Row = Record<string, unknown> & { _id: string; _creationTime: number };

export interface FakeConvexCtx {
  ctx: MutationCtx;
  rows: (tableName: string) => Row[];
  get: (id: string) => Row | null;
  /** Sign in as this user, creating their `users` row if it is missing. */
  signIn: (userId: string) => void;
  scheduled: unknown[][];
  deletedStorage: string[];
}

/**
 * In-memory Convex `MutationCtx` supporting index predicates (`eq`, `gt`,
 * `gte`, `lt`, `lte`), `unique()` multi-row checks, `patch` with `undefined`
 * field removal, scheduled calls, and `storage.delete`.
 */
export function createFakeConvexCtx(): FakeConvexCtx {
  const tables = new Map<string, Map<string, Row>>();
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

  const db = {
    get: (id: string) => Promise.resolve(table(tableOf(id)).get(id) ?? null),
    insert: (name: string, doc: Record<string, unknown>) => {
      const id = nextId++;
      const _id = `${name}:${id}`;
      const row: Row = { _id, _creationTime: id };
      for (const [key, value] of Object.entries(doc)) {
        if (value !== undefined) row[key] = value;
      }
      table(name).set(_id, row);
      return Promise.resolve(_id);
    },
    patch: (id: string, patch: Record<string, unknown>) => {
      const row = table(tableOf(id)).get(id);
      if (!row) return Promise.reject(new Error(`Missing document ${id}`));
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) delete row[key];
        else row[key] = value;
      }
      return Promise.resolve();
    },
    replace: (id: string, doc: Record<string, unknown>) => {
      const row = table(tableOf(id)).get(id);
      if (!row) return Promise.reject(new Error(`Missing document ${id}`));
      const { _id, _creationTime } = row;
      table(tableOf(id)).set(id, { ...doc, _id, _creationTime });
      return Promise.resolve();
    },
    delete: (id: string) => {
      table(tableOf(id)).delete(id);
      return Promise.resolve();
    },
    query: (name: string) => {
      const filters: Array<(row: Row) => boolean> = [];
      let reverse = false;
      const range = {
        eq: (field: string, value: unknown) => {
          filters.push((row) => row[field] === value);
          return range;
        },
        gt: (field: string, value: unknown) => {
          filters.push(
            (row) =>
              (row[field] as number | string) > (value as number | string),
          );
          return range;
        },
        gte: (field: string, value: unknown) => {
          filters.push(
            (row) =>
              (row[field] as number | string) >= (value as number | string),
          );
          return range;
        },
        lt: (field: string, value: unknown) => {
          filters.push(
            (row) =>
              (row[field] as number | string) < (value as number | string),
          );
          return range;
        },
        lte: (field: string, value: unknown) => {
          filters.push(
            (row) =>
              (row[field] as number | string) <= (value as number | string),
          );
          return range;
        },
      };

      const matching = (): Row[] => {
        const list = [...table(name).values()].filter((row) =>
          filters.every((keep) => keep(row)),
        );
        if (list.some((row) => typeof row.createdAt === "number")) {
          list.sort(
            (a, b) =>
              ((a.createdAt as number) ?? 0) - ((b.createdAt as number) ?? 0) ||
              a._creationTime - b._creationTime,
          );
        }
        return reverse ? [...list].reverse() : list;
      };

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
        withIndex: (_index: string, build?: (q: typeof range) => unknown) => {
          build?.(range);
          return chain;
        },
        order: (direction: "asc" | "desc") => {
          reverse = direction === "desc";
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
          const sortKey = (row: Row) => [
            (row.createdAt as number) ?? 0,
            row._creationTime,
          ];
          const after = (row: Row, cursor: string) => {
            const [createdAt, creation] = JSON.parse(cursor) as number[];
            const [rowCreatedAt, rowCreation] = sortKey(row);
            return (
              rowCreatedAt > createdAt ||
              (rowCreatedAt === createdAt && rowCreation > creation)
            );
          };
          const rest = matching()
            .sort((a, b) => {
              const [ac, an] = sortKey(a);
              const [bc, bn] = sortKey(b);
              return ac - bc || an - bn;
            })
            .filter((row) => opts.cursor === null || after(row, opts.cursor));
          const page = rest.slice(0, opts.numItems);
          const last = page[page.length - 1];
          return Promise.resolve({
            page,
            isDone: rest.length <= opts.numItems,
            continueCursor: last ? JSON.stringify(sortKey(last)) : opts.cursor,
          });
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
    rows: (name: string) => [...table(name).values()],
    get: (id: string) => table(tableOf(id)).get(id) ?? null,
    signIn: (userId: string) => {
      signedInAs = userId;
      const users = table("users");
      if (!users.has(userId)) {
        users.set(userId, { _id: userId, _creationTime: 0 });
      }
    },
    scheduled,
    deletedStorage,
  };
}
