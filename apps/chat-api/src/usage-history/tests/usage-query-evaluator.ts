import type {
  UsageComparison,
  UsageCondition,
  UsageExpr,
  UsageQuery,
} from '../queries/usage-history.queries';

/*
 * Runs a usage query document over rows held in memory, so that a test shows
 * which calls a document counts instead of comparing its text. It knows only
 * what the history, totals and daily sessions documents use and throws on anything else. It
 * cuts the rows at `page.limit` and ignores `sort`: the mapper ranks the rows itself
 * (openspec/changes/archive/2026-12-16-count-failed-usage-requests/design.md, D6).
 */

type Cell = string | number | Date | null;

/** One row: every column the source has; a timestamp is a Date, a missing value null. */
export type UsageRow = Readonly<Record<string, Cell>>;

const cellOf = (row: UsageRow, name: string): Cell => {
  if (!(name in row)) throw new Error(`The source has no column ${name}`);
  return row[name];
};

/*
 * The text ClickHouse `toString` gives; NULL stays NULL. A decimal never has an
 * exponent there, so a small sum is written out at the 12 digits ADAS stores.
 */
const toText = (cell: Cell): string | null => {
  if (cell === null) return null;
  if (cell instanceof Date) {
    return cell.toISOString().replace('T', ' ').replace('Z', '');
  }
  const text = String(cell);
  return typeof cell === 'number' && text.includes('e')
    ? cell.toFixed(12)
    : text;
};

const truncateToDay = (cell: Cell): Date | null => {
  if (cell === null) return null;
  if (!(cell instanceof Date)) throw new Error('date_trunc takes a timestamp');
  return new Date(
    Date.UTC(cell.getUTCFullYear(), cell.getUTCMonth(), cell.getUTCDate()),
  );
};

const AGGREGATES: ReadonlySet<string> = new Set(['count', 'sum', 'max']);

const isAggregate = (expr: UsageExpr): boolean =>
  expr.type === 'fn' &&
  (AGGREGATES.has(expr.name) || expr.args.some(isAggregate));

/* One expression over one row. */
const scalar = (expr: UsageExpr, row: UsageRow, callerHash: string): Cell => {
  switch (expr.type) {
    case 'field':
      return cellOf(row, expr.name);
    case 'param':
      if (expr.name !== 'caller.user_hash') {
        throw new Error(`Unknown caller value ${expr.name}`);
      }
      return callerHash;
    case 'value':
      if (expr.value_type === 'timestamp') return new Date(Number(expr.value));
      return expr.value_type === 'integer' ? Number(expr.value) : expr.value;
    case 'fn': {
      const args = expr.args;
      const at = (index: number): Cell => scalar(args[index], row, callerHash);
      switch (expr.name) {
        case 'to_string':
          return toText(at(0));
        case 'date_trunc':
          if (at(0) !== 'day') throw new Error('date_trunc knows only day');
          return truncateToDay(at(1));
        case 'equals':
          return at(0) === null || at(1) === null
            ? null
            : Number(at(0) === at(1));
        case 'if':
          return at(0) === 1 ? at(1) : at(2);
        default:
          throw new Error(`Unknown function ${expr.name}`);
      }
    }
    default:
      throw new Error(`Unknown expression ${expr.type}`);
  }
};

/* One expression over a group: an aggregate, or a grouped value. */
const overGroup = (
  expr: UsageExpr,
  group: readonly UsageRow[],
  callerHash: string,
): Cell => {
  if (expr.type !== 'fn' || !isAggregate(expr)) {
    if (group.length === 0) throw new Error('A plain column needs a row');
    return scalar(expr, group[0], callerHash);
  }
  if (expr.distinct && expr.name !== 'count') {
    throw new Error('distinct is supported only on count');
  }
  if (expr.name === 'to_string') {
    return toText(overGroup(expr.args[0], group, callerHash));
  }
  if (expr.name === 'count' && expr.args.length === 0) return group.length;
  const [arg] = expr.args;
  /*
   * SQL aggregates skip NULL and give NULL when no value is left. ClickHouse
   * gives 0 for the sum of a column that is not nullable; whether the rollup's
   * counts are is not known, so this is the stricter answer.
   */
  const values = group
    .map((row) => scalar(arg, row, callerHash))
    .filter((cell) => cell !== null);
  if (expr.name === 'count' && expr.distinct) {
    return new Set(values.map((cell) => cell.valueOf())).size;
  }
  if (expr.name === 'sum') {
    return values.length === 0
      ? null
      : values.reduce<number>((sum, cell) => sum + Number(cell), 0);
  }
  if (expr.name === 'max') {
    return values.reduce<Cell>(
      (max, cell) => (max === null || cell > max ? cell : max),
      null,
    );
  }
  throw new Error(`Unknown aggregate ${expr.name}`);
};

const isNullLiteral = (expr: UsageExpr): boolean =>
  expr.type === 'value' && expr.value_type === 'null';

const compares = (
  { op, args }: UsageComparison,
  row: UsageRow,
  callerHash: string,
): boolean => {
  const [leftExpr, rightExpr] = args;
  const left = scalar(leftExpr, row, callerHash);
  if (op === 'in') {
    if (rightExpr.type !== 'array') throw new Error('in takes an array');
    return (
      left !== null &&
      rightExpr.items.some((item) => scalar(item, row, callerHash) === left)
    );
  }
  if (isNullLiteral(rightExpr)) {
    if (op === 'eq') return left === null;
    if (op === 'ne') return left !== null;
    throw new Error(`${op} does not take a null literal`);
  }
  const right = scalar(rightExpr, row, callerHash);
  /* Any other comparison with NULL is NULL, which keeps no row. */
  if (left === null || right === null) return false;
  switch (op) {
    case 'eq':
      return left.valueOf() === right.valueOf();
    case 'ne':
      return left.valueOf() !== right.valueOf();
    case 'ge':
      return left >= right;
    case 'lt':
      return left < right;
    default:
      throw new Error(`Unknown operator ${String(op)}`);
  }
};

/*
 * A comparison, or conditions joined by `and`/`or` at any depth. A comparison
 * with NULL counts as false, which keeps the same rows as SQL's NULL because
 * the documents have no `not`.
 */
const matches = (
  condition: UsageCondition,
  row: UsageRow,
  callerHash: string,
): boolean => {
  switch (condition.op) {
    case 'and':
      return condition.args.every((arg) => matches(arg, row, callerHash));
    case 'or':
      return condition.args.some((arg) => matches(arg, row, callerHash));
    default:
      return compares(condition, row, callerHash);
  }
};

/**
 * The rows a usage query answers over `rows`, for the caller with `callerHash`.
 * They are cut at the page limit, as ADAS cuts them, but not sorted.
 */
export const evaluateUsageQuery = (
  query: UsageQuery,
  rows: readonly UsageRow[],
  callerHash: string,
): Record<string, unknown>[] => {
  if (query.mode !== 'aggregate' || query.filter.op !== 'and') {
    throw new Error('Only aggregates over a conjunction are supported');
  }
  const kept = rows.filter((row) => matches(query.filter, row, callerHash));
  const keys = query.group_by.map((alias) => {
    const column = query.select.find((candidate) => candidate.as === alias);
    if (!column) throw new Error(`group_by names no column ${String(alias)}`);
    return column.expr;
  });
  const groups = new Map<string, UsageRow[]>();
  for (const row of kept) {
    const key = JSON.stringify(
      keys.map((expr) => scalar(expr, row, callerHash)),
    );
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  /* A global aggregate answers one row even over no row. */
  if (keys.length === 0 && groups.size === 0) groups.set('', []);
  return [...groups.values()]
    .slice(0, query.page.limit)
    .map((group) =>
      Object.fromEntries(
        query.select.map(({ expr, as }) => [
          as,
          overGroup(expr, group, callerHash),
        ]),
      ),
    );
};
