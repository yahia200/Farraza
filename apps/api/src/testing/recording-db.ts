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
  const query = async (statement: string | { text: string }) => {
    const sql = typeof statement === 'string' ? statement : statement.text;
    // The client sets up each connection it takes with `set_config`: not a repository's statement.
    if (!sql.startsWith('SELECT set_config(')) statements.push(sql);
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
    statements: statements as readonly string[],
    /** How many statements select from `table` (as their own `FROM`, not as a join). */
    statementsReading(table: string): number {
      return statements.filter((sql) =>
        sql.includes(`FROM "public"."${table}"`),
      ).length;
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
