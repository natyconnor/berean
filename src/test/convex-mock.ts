/**
 * The Convex mock for component and hook tests. This module stands in for both
 * `convex/react` and `convex-helpers/react/cache`; keep the generated `api`
 * real, so a misspelled function or a result of the wrong shape fails
 * typecheck.
 *
 *   import { api } from "../../convex/_generated/api";
 *   import { convexMock, LOADING } from "@/test/convex-mock";
 *
 *   vi.mock("convex/react", () => import("@/test/convex-mock"));
 *   vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));
 *
 *   const memorize = convexMock.mutation(api.verseMemory.memorize);
 *
 *   beforeEach(() => {
 *     convexMock.query(api.packs.listMine).mockReturnValue([]);
 *     convexMock.query(api.packs.get).mockReturnValue(LOADING);
 *     memorize.mockResolvedValue({ ... });
 *   });
 *
 *   it("...", () => {
 *     render(<Page />);
 *     expect(memorize).toHaveBeenCalledWith({ ... });
 *   });
 *
 * - `convexMock.query`, `.mutation` and `.action` return the one `vi.fn` for
 *   that function, so set it up and assert on it like any other mock.
 * - Everything resets before each test. Put setup in `beforeEach` or the test,
 *   not at the top of the file.
 * - Calling a function the test didn't set up throws an error naming it, and
 *   fails the test even if the component catches the error.
 * - A `mockImplementation` for a query runs on every render. Return the same
 *   object each time, as Convex does, or effects that depend on it will loop.
 * - A paginated query returns `pageOf(items)`. `convexMock.loadMore` is the
 *   `loadMore` every paginated query hands out.
 * - "No export is defined on the mock" means a component uses a Convex hook
 *   this file lacks. Add the hook here.
 */
import { cleanup } from "@testing-library/react";
import {
  getFunctionName,
  type FunctionArgs,
  type FunctionReference,
  type FunctionReturnType,
  type PaginationResult,
} from "convex/server";
import { afterEach, beforeEach, vi, type Mock } from "vitest";

/** Return this from a query that has no result yet. */
export const LOADING = Symbol("loading");

/** A paginated query's result. `isDone: false` leaves more to load. */
export function pageOf<T>(items: T[], isDone = true): PaginationResult<T> {
  return { page: items, isDone, continueCursor: "" };
}

type Query = FunctionReference<"query">;
type Mutation = FunctionReference<"mutation">;
type Action = FunctionReference<"action">;
type AsyncMock<F extends Mutation | Action> = Mock<
  (args: FunctionArgs<F>) => Promise<FunctionReturnType<F>>
>;

type ConnectionListener = (state: { isWebSocketConnected: boolean }) => void;

const mocks = new Map<string, Mock>();
const connectionListeners = new Set<ConnectionListener>();
const connectionState = vi.fn(() => ({
  isWebSocketConnected: true,
  hasInflightRequests: false,
}));
const lastQueryArgs = new Map<string, unknown>();
const mistakes = new Set<string>();

function mistake(message: string): Error {
  mistakes.add(message);
  return new Error(message);
}

/** The mistakes since the last call. A test that leaves any behind fails. */
export function takeMistakes(): string[] {
  const messages = [...mistakes];
  mistakes.clear();
  return messages;
}

/** `api.packs.get`, as the test would write it. */
function nameOf(ref: Query | Mutation | Action): string {
  return `api.${getFunctionName(ref).replace(/[:/]/g, ".")}`;
}

function mockFor(
  kind: "query" | "mutation" | "action",
  ref: Query | Mutation | Action,
): Mock {
  const name = nameOf(ref);
  const existing = mocks.get(name);
  if (existing) return existing;

  const notSetUp = () =>
    mistake(
      `${name} was called, but this test didn't set it up. Use convexMock.${kind}(${name}).`,
    );
  const mock: Mock =
    kind === "query"
      ? vi.fn(() => {
          throw notSetUp();
        })
      : vi.fn(() => Promise.reject(notSetUp()));
  mocks.set(name, mock);
  return mock;
}

function runQuery(ref: Query, args: unknown): unknown {
  const result: unknown = mockFor("query", ref)(args);
  if (result === undefined) {
    throw mistake(
      `The mock for ${nameOf(ref)} returned undefined. Return LOADING, or null for "not found".`,
    );
  }
  return result;
}

export const convexMock = {
  query: <F extends Query>(ref: F) =>
    mockFor("query", ref) as Mock<
      (args: FunctionArgs<F>) => FunctionReturnType<F> | typeof LOADING
    >,
  mutation: <F extends Mutation>(ref: F) =>
    mockFor("mutation", ref) as AsyncMock<F>,
  action: <F extends Action>(ref: F) => mockFor("action", ref) as AsyncMock<F>,
  /** What the hook last got for this query: its args, or `"skip"`. */
  lastQueryArgs: (ref: Query): unknown => lastQueryArgs.get(nameOf(ref)),
  loadMore: vi.fn<(numItems: number) => void>(),
  /** Drop or restore the connection, telling the client's subscribers. */
  setConnected(isWebSocketConnected: boolean) {
    const state = { isWebSocketConnected, hasInflightRequests: false };
    connectionState.mockReturnValue(state);
    for (const listener of connectionListeners) listener(state);
  },
};

beforeEach(() => {
  for (const mock of mocks.values()) mock.mockReset();
  convexMock.loadMore.mockReset();
  useConvexAuth.mockReset();
  connectionState.mockReset();
  connectionListeners.clear();
  lastQueryArgs.clear();
  mistakes.clear();
});

afterEach(() => {
  // Throwing skips the cleanup in setup.ts, which would break the next test.
  cleanup();
  const messages = takeMistakes();
  if (messages.length > 0) throw new Error(messages.join("\n"));
});

// What components import from the two mocked modules.

export function useQuery(ref: Query, args: unknown = {}): unknown {
  lastQueryArgs.set(nameOf(ref), args);
  if (args === "skip") return undefined;
  const result = runQuery(ref, args);
  return result === LOADING ? undefined : result;
}

export function usePaginatedQuery(
  ref: Query,
  args: unknown,
  { initialNumItems }: { initialNumItems: number },
) {
  const { loadMore } = convexMock;
  lastQueryArgs.set(nameOf(ref), args);
  const result =
    args === "skip"
      ? LOADING
      : (runQuery(ref, {
          ...(args as object),
          paginationOpts: { numItems: initialNumItems, cursor: null },
        }) as PaginationResult<unknown> | typeof LOADING);
  if (result === LOADING) {
    return { results: NO_RESULTS, status: "LoadingFirstPage", loadMore };
  }
  const status = result.isDone ? "Exhausted" : "CanLoadMore";
  return { results: result.page, status, loadMore };
}

const NO_RESULTS: unknown[] = [];

export const useMutation = (ref: Mutation) => mockFor("mutation", ref);

export const useAction = (ref: Action) => mockFor("action", ref);

const client = {
  /** Shares its mock with `useQuery`. LOADING never resolves. */
  query: (ref: Query, args: unknown = {}): Promise<unknown> =>
    new Promise((resolve) => {
      const result = runQuery(ref, args);
      if (result !== LOADING) resolve(result);
    }),
  mutation: (ref: Mutation, args: unknown = {}): unknown =>
    mockFor("mutation", ref)(args),
  action: (ref: Action, args: unknown = {}): unknown =>
    mockFor("action", ref)(args),
  connectionState,
  subscribeToConnectionState: (listener: ConnectionListener) => {
    connectionListeners.add(listener);
    return () => {
      connectionListeners.delete(listener);
    };
  },
};

export const useConvex = () => client;

/** Signed in, unless the test says `useConvexAuth.mockReturnValue(...)`. */
export const useConvexAuth = vi.fn(() => ({
  isAuthenticated: true,
  isLoading: false,
}));

/** Connected and idle, unless the test says otherwise in the same way. */
export const useConvexConnectionState = connectionState;
