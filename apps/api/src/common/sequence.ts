import { Prisma } from '@prisma/client';

/**
 * Next number in a prefixed sequence such as JC-2026-#### or DRL-###. Must be called inside the transaction that
 * inserts the row.
 *  - Takes an exclusive lock on this prefix's row in SequenceLock (created on first use), held until the transaction
 *    commits or rolls back, so concurrent creates for the same prefix queue instead of both reading the same "last"
 *    number and colliding on the unique column. A row lock is used rather than MySQL's GET_LOCK, which is
 *    session-scoped and would outlive the transaction on a pooled connection.
 *  - Reads the highest number with a locking read, so it sees rows committed while this transaction waited for the
 *    lock (a plain read could use an older snapshot). LOCK IN SHARE MODE rather than FOR SHARE: MariaDB (Hostinger's
 *    managed hosting) does not accept FOR SHARE, and MySQL 8 accepts both.
 *  - Reads the number numerically: sorting the text puts DRL-1000 before DRL-999, which would hand out 1000 again.
 * Table and column are code constants, never user input.
 */
export async function nextSequence(tx: Prisma.TransactionClient, table: 'JobCard' | 'Asset', column: 'jobNo' | 'assetNumber', prefix: string) {
  await tx.$executeRaw`INSERT INTO \`SequenceLock\` (\`key\`) VALUES (${`${table}:${prefix}`}) ON DUPLICATE KEY UPDATE \`key\` = \`key\``;
  const col = Prisma.raw(`\`${column}\``);
  const tbl = Prisma.raw(`\`${table}\``);
  const start = prefix.length + 1;
  const rows = await tx.$queryRaw<{ n: bigint | number | null }[]>`
    SELECT MAX(CAST(SUBSTRING(${col}, ${start}) AS UNSIGNED)) AS n
    FROM ${tbl}
    WHERE ${col} LIKE ${`${prefix}%`} AND SUBSTRING(${col}, ${start}) REGEXP '^[0-9]+$'
    LOCK IN SHARE MODE`;
  return Number(rows[0]?.n ?? 0) + 1;
}
