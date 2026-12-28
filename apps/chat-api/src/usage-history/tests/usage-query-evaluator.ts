import type {
  UsageComparison,
  UsageCondition,
  UsageExpr,
  UsageQuery,
} from '../queries/usage-history.queries';

/*
 * Runs a usage query document over rows held in memory, so that a test shows
 * which calls a document counts instead of comparing its text. It knows only
 * what the history, totals and sessions documents of both sources use and
 * throws on anything else. It keeps the groups `having` keeps, over the
 * select aliases, and sorts them by `sort`, as ADAS does (NULL last ascending,
 * first descending), before it cuts them at `page.limit`, so a test can page
 * through a window
 * (openspec/changes/archive/2026-12-16-count-failed-usage-requests/design.md, D6;
 * openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D8).
 */

type Cell = string | number | boolean | Date | readonly string[] | null;

/**
 * One row: every column the source has; a timestamp is a Date, a boolean a
 * boolean, an array column an array of strings, a missing value null.
 */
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
  if (Array.isArray(cell)) throw new Error('to_string takes no array');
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

const AGGREGATES: ReadonlySet<string> = new Set([
  'count',
  'sum',
  'max',
  'min',
  'groupUniqArrayArray',
]);

/* A boolean call's answer: ClickHouse's UInt8 for `equals`, a boolean for the others. */
const isTrue = (cell: Cell): boolean => cell === 1 || cell === true;

const textOf = (cell: Cell, name: string): string | null => {
  if (cell === null) return null;
  if (typeof cell !== 'string') throw new Error(`${name} takes text`);
  return cell;
};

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
      if (expr.value_type === 'boolean') return expr.value === 'true';
      return ['integer', 'long', 'decimal'].includes(expr.value_type)
        ? Number(expr.value)
        : expr.value;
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
          return isTrue(at(0)) ? at(1) : at(2);
        case 'not_empty': {
          const value = textOf(at(0), 'not_empty');
          return value === null ? null : value !== '';
        }
        case 'starts_with': {
          const [value, prefix] = [
            textOf(at(0), 'starts_with'),
            textOf(at(1), 'starts_with'),
          ];
          return value === null || prefix === null
            ? null
            : value.startsWith(prefix);
        }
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
  if (expr.name === 'array_length') {
    const array = overGroup(expr.args[0], group, callerHash);
    if (array !== null && !Array.isArray(array)) {
      throw new Error('array_length takes an array');
    }
    return array === null ? 0 : array.length;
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
    .filter((cell): cell is NonNullable<Cell> => cell !== null);
  if (expr.name === 'count' && expr.distinct) {
    return new Set(values.map((cell) => cell.valueOf())).size;
  }
  if (expr.name === 'sum') {
    return values.length === 0
      ? null
      : values.reduce<number>((sum, cell) => sum + Number(cell), 0);
  }
  if (expr.name === 'max' || expr.name === 'min') {
    const isBetter = (cell: NonNullable<Cell>, best: Cell): boolean =>
      best === null || (expr.name === 'max' ? cell > best : cell < best);
    return values.reduce<Cell>(
      (best, cell) => (isBetter(cell, best) ? cell : best),
      null,
    );
  }
  if (expr.name === 'groupUniqArrayArray') {
    const items = values.flatMap((cell) => {
      if (!Array.isArray(cell)) {
        throw new Error('groupUniqArrayArray takes an array column');
      }
      return cell as readonly string[];
    });
    return [...new Set(items)];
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
    default:
      return orders(op, left, right);
  }
};

/* An ordering comparison of two non-NULL cells of one kind. */
/*
 * Two non-NULL cells of one kind in ascending order: an instant by its time, a
 * number by its value, and text byte by byte in UTF-8, as ClickHouse compares
 * strings (not JavaScript's UTF-16 code-unit order).
 */
const compareValues = (left: unknown, right: unknown, what: string): number => {
  const [a, b] = [left, right].map((cell) =>
    cell instanceof Date ? cell.getTime() : cell,
  ) as [string | number, string | number];
  if (typeof a !== typeof b) throw new Error(`${what} compares unlike cells`);
  if (typeof a === 'string' && typeof b === 'string') {
    return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  }
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

const orders = (
  op: UsageComparison['op'],
  left: unknown,
  right: unknown,
): boolean => {
  const order = compareValues(left, right, op);
  switch (op) {
    case 'ge':
      return order >= 0;
    case 'gt':
      return order > 0;
    case 'le':
      return order <= 0;
    case 'lt':
      return order < 0;
    default:
      throw new Error(`Unknown operator ${String(op)}`);
  }
};

/*
 * A `having` condition over one output row: a field names a select alias,
 * and a comparison with NULL keeps no group, as in SQL.
 */
const comparesOutput = (
  { op, args }: UsageComparison,
  output: Record<string, unknown>,
  callerHash: string,
): boolean => {
  const [left, right] = args.map((expr) => {
    if (expr.type === 'field') {
      if (!(expr.name in output)) {
        throw new Error(`having names no output column ${expr.name}`);
      }
      return output[expr.name];
    }
    if (expr.type !== 'value') {
      throw new Error('having takes fields and values');
    }
    return scalar(expr, {}, callerHash);
  });
  if (left == null || right == null) return false;
  if (op === 'eq') return left.valueOf() === right.valueOf();
  if (op === 'ne') return left.valueOf() !== right.valueOf();
  return orders(op, left, right);
};

const keepsGroup = (
  condition: UsageCondition,
  output: Record<string, unknown>,
  callerHash: string,
): boolean => {
  switch (condition.op) {
    case 'and':
      return condition.args.every((arg) => keepsGroup(arg, output, callerHash));
    case 'or':
      return condition.args.some((arg) => keepsGroup(arg, output, callerHash));
    default:
      return comparesOutput(condition, output, callerHash);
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

/* Two output cells in ascending order; NULL sorts after every value. */
const compareCells = (left: unknown, right: unknown): number => {
  if (left === right) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return compareValues(left, right, 'sort');
};

/* The output rows in the order of `sort`; NULL last ascending, first descending. */
const sortRows = (
  rows: Record<string, unknown>[],
  sort: UsageQuery['sort'],
): Record<string, unknown>[] =>
  [...rows].sort((left, right) => {
    for (const { field, dir } of sort) {
      if (typeof field !== 'string' || !(field in left)) {
        throw new Error(`sort names no output column ${String(field)}`);
      }
      const order = compareCells(left[field], right[field]);
      if (order !== 0) return dir === 'desc' ? -order : order;
    }
    return 0;
  });

/**
 * The rows a usage query answers over `rows`, for the caller with `callerHash`.
 * They are sorted and cut at the page limit, as ADAS does.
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
  const answered = [...groups.values()].map((group) =>
    Object.fromEntries(
      query.select.map(({ expr, as }) => [
        as,
        overGroup(expr, group, callerHash),
      ]),
    ),
  );
  const { having } = query;
  const groupsKept = having
    ? answered.filter((output) => keepsGroup(having, output, callerHash))
    : answered;
  return sortRows(groupsKept, query.sort).slice(0, query.page.limit);
};
