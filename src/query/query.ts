import type { FilterQuery, ProjectionSpec, SortSpec } from './matcher.js';
import type { TransactionSession } from '../transactions/transaction.js';

export interface PopulateOption {
  path: string;
  select?: ProjectionSpec;
  model?: string;
}

export interface QueryExecutionState {
  filter: FilterQuery;
  sort?: SortSpec;
  limit?: number;
  skip?: number;
  projection?: ProjectionSpec;
  lean: boolean;
  populates: PopulateOption[];
  session?: TransactionSession;
  afterId?: string;
  beforeId?: string;
}

export type QueryExecutor<TResult> = (
  state: QueryExecutionState
) => Promise<TResult>;

/**
 * Chainable, awaitable (thenable) Mongoose-style Query builder.
 *
 * Example:
 *   const users = await User.find({ active: true })
 *     .where('age').gte(18)
 *     .sort({ createdAt: -1 })
 *     .skip(10)
 *     .limit(20)
 *     .select('name email')
 *     .populate('organization')
 *     .lean();
 */
export class KitQuery<TResult = unknown, TDoc = Record<string, unknown>>
  implements PromiseLike<TResult>
{
  private state: QueryExecutionState;
  private readonly executor: QueryExecutor<TResult>;
  private activePath?: string;

  constructor(
    filter: FilterQuery<TDoc>,
    executor: QueryExecutor<TResult>,
    initial?: Partial<QueryExecutionState>
  ) {
    this.state = {
      filter: { ...(filter as FilterQuery) },
      sort: initial?.sort,
      limit: initial?.limit,
      skip: initial?.skip,
      projection: initial?.projection,
      lean: initial?.lean ?? false,
      populates: initial?.populates ? [...initial.populates] : [],
      session: initial?.session,
      afterId: initial?.afterId,
      beforeId: initial?.beforeId,
    };
    this.executor = executor;
  }

  where(path: string, val?: unknown): this {
    this.activePath = path;
    if (val !== undefined) {
      this.state.filter[path] = val;
    }
    return this;
  }

  private addPathOp(op: string, val: unknown): this {
    if (!this.activePath) {
      throw new Error(`Call .where('field') before .${op}()`);
    }
    const existing = this.state.filter[this.activePath];
    if (
      existing !== null &&
      typeof existing === 'object' &&
      !Array.isArray(existing) &&
      !(existing instanceof Date) &&
      !(existing instanceof RegExp)
    ) {
      (existing as Record<string, unknown>)[op] = val;
    } else {
      this.state.filter[this.activePath] = { [op]: val };
    }
    return this;
  }

  equals(val: unknown): this {
    if (!this.activePath) {
      throw new Error("Call .where('field') before .equals()");
    }
    this.state.filter[this.activePath] = val;
    return this;
  }

  ne(val: unknown): this {
    return this.addPathOp('$ne', val);
  }

  gt(val: unknown): this {
    return this.addPathOp('$gt', val);
  }

  gte(val: unknown): this {
    return this.addPathOp('$gte', val);
  }

  lt(val: unknown): this {
    return this.addPathOp('$lt', val);
  }

  lte(val: unknown): this {
    return this.addPathOp('$lte', val);
  }

  in(vals: unknown[]): this {
    return this.addPathOp('$in', vals);
  }

  nin(vals: unknown[]): this {
    return this.addPathOp('$nin', vals);
  }

  regex(pattern: RegExp | string): this {
    return this.addPathOp('$regex', pattern);
  }

  exists(flag = true): this {
    return this.addPathOp('$exists', flag);
  }

  sort(spec: SortSpec): this {
    this.state.sort = spec;
    return this;
  }

  limit(n: number): this {
    this.state.limit = n;
    return this;
  }

  skip(n: number): this {
    this.state.skip = n;
    return this;
  }

  select(projection: ProjectionSpec): this {
    this.state.projection = projection;
    return this;
  }

  lean<TLeanResult = TResult>(flag = true): KitQuery<TLeanResult, TDoc> {
    this.state.lean = flag;
    return this as unknown as KitQuery<TLeanResult, TDoc>;
  }

  populate(pathOrOption: string | PopulateOption, select?: ProjectionSpec): this {
    if (typeof pathOrOption === 'string') {
      const paths = pathOrOption.trim().split(/\s+/).filter(Boolean);
      for (const p of paths) {
        this.state.populates.push({ path: p, select });
      }
    } else {
      this.state.populates.push(pathOrOption);
    }
    return this;
  }

  session(sess?: TransactionSession): this {
    this.state.session = sess;
    return this;
  }

  /** Keyset pagination: return documents whose `_id` is strictly greater than `id`. */
  after(id: string): this {
    this.state.afterId = id;
    return this;
  }

  /** Keyset pagination: return documents whose `_id` is strictly less than `id`. */
  before(id: string): this {
    this.state.beforeId = id;
    return this;
  }

  /**
   * Async cursor iterator over query results in configurable batches.
   * Usage: `for await (const doc of User.find().cursor(50)) { ... }`
   */
  async *cursor(
    batchSize = 100
  ): AsyncGenerator<
    TResult extends Array<infer U> ? U : NonNullable<TResult>,
    void,
    unknown
  > {
    const res = await this.exec();
    const list = Array.isArray(res) ? res : res !== null && res !== undefined ? [res] : [];
    const step = Math.max(1, batchSize);
    for (let i = 0; i < list.length; i += step) {
      const chunk = list.slice(i, i + step);
      for (const item of chunk) {
        yield item as TResult extends Array<infer U> ? U : NonNullable<TResult>;
      }
      // Yield to event loop between batches so large iterations stay responsive
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }

  getFilter(): FilterQuery {
    return this.state.filter;
  }

  async exec(): Promise<TResult> {
    return this.executor(this.state);
  }

  then<TResult1 = TResult, TResult2 = never>(
    onfulfilled?: ((value: TResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.exec().then(onfulfilled, onrejected);
  }

  catch<TResult2 = never>(
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult | TResult2> {
    return this.exec().catch(onrejected);
  }

  finally(onfinally?: (() => void) | null): Promise<TResult> {
    return this.exec().finally(onfinally);
  }
}
