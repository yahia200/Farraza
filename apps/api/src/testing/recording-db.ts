import postgres from '@prisma/orm-postgres/runtime';
import pg from 'pg';
import { contract } from '../prisma/db.js';
import type { PrismaService } from '../prisma/prisma.service.js';

type Row = Record<string, unknown>;

/**
 * The real Prisma client over a connection that records each statement instead of running it, for
 * specs about the SQL a repository sends. A statement answers with no rows unless `answer` gives some.
 */
export function recordingDb(answer: (sql: string) => Row[] = () => []) {
  const statements: string[] = [];
  const sent: { sql: string; values: unknown[] }[] = [];
  const query = async (
    statement: string | { text: string; values?: unknown[] },
    values?: unknown[],
  ) => {
    const sql = typeof statement === 'string' ? statement : statement.text;
    statements.push(sql);
    sent.push({
      sql,
      values:
        values ?? (typeof statement === 'string' ? [] : statement.values) ?? [],
    });
    const rows = answer(sql);
    return { rows, rowCount: rows.length, fields: [] };
  };
  // A pool opens no connection until asked, and `connect` is replaced before anything asks.
  const pool = new pg.Pool();
  pool.connect = (async () => ({
    query,
    release() {},
    on() {},
    off() {},
  })) as never;
  const db = postgres({ contract, pg: pool, verifyContractSignature: false });

  return {
    prisma: { db } as unknown as PrismaService,
    /** Every statement sent, in order. */
    statements,
    /** What each UPDATE of `table` that writes `column` set it to, in the order sent. */
    valuesSet(table: string, column: string): unknown[] {
      const parameter = new RegExp(
        `^UPDATE "public"\\."${table}" SET .*?"${column}" = \\$(\\d+)`,
      );
      return sent.flatMap(({ sql, values }) => {
        const match = parameter.exec(sql);
        return match ? [values[Number(match[1]) - 1]] : [];
      });
    },
    /** The columns of `table` that any statement reads back, sorted. Filters and joins don't count. */
    columnsRead(table: string): string[] {
      // A table the query already names gets an alias (`jobs_2`), and an EXISTS reads `AS "_exists"`.
      const column = new RegExp(
        `"${table}(?:_\\d+)?"\\."(\\w+)" AS (?!"_exists")`,
        'g',
      );
      const names = statements.flatMap((sql) =>
        [...sql.matchAll(column)].map((match) => match[1]!),
      );
      return [...new Set(names)].sort();
    },
  };
}
