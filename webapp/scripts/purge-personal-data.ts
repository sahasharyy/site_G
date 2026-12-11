/**
 * The scheduled half of the retention rule (D3).
 *
 *   npm run purge:personal-data            # erase everything past the window
 *   npm run purge:personal-data -- --dry-run
 *
 * The panel already hides requests past their window at read time, so nothing
 * here is what makes them invisible. This is what makes them actually *go* —
 * data that is merely not displayed has not been deleted, and would still be in
 * a database dump, a backup, or the next person's SELECT.
 *
 * Also prunes long-expired admin sessions, for the same reason. Exits non-zero
 * if anything past the window still holds personal data, so a green cron entry
 * cannot imply a job that half-worked.
 */

import { prisma } from "@/lib/db";
import { purgeExpired, RETENTION_DAYS, retentionCutoff } from "@/lib/admin/personal-data";
import { pruneExpiredSessions } from "@/lib/admin-session";
import { pruneDevInbox } from "@/lib/mail";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const cutoff = retentionCutoff();

  console.log(`Retention: ${RETENTION_DAYS} days`);
  console.log(`Cutoff:    ${cutoff.toISOString()} — anything created before this is erased`);

  const due = await prisma.orderRequest.count({
    where: { createdAt: { lt: cutoff }, anonymizedAt: null },
  });
  console.log(`Requests past the window and not yet erased: ${due}`);

  if (dryRun) {
    console.log("\n--dry-run: nothing was changed.");
    return;
  }

  const report = await purgeExpired(prisma);
  console.log(`\nErased:          ${report.erased}`);
  console.log(`Already erased:  ${report.alreadyErased}`);

  const sessions = await pruneExpiredSessions(prisma);
  console.log(`Expired admin sessions removed: ${sessions}`);

  // The copies of requests written to files when no mail service is set up.
  const mails = await pruneDevInbox(cutoff);
  console.log(`Dev-inbox messages past the window removed: ${mails}`);

  const remaining = await prisma.orderRequest.count({
    where: { createdAt: { lt: cutoff }, anonymizedAt: null },
  });
  if (remaining > 0) {
    throw new Error(`${remaining} request(s) past the window are still not erased`);
  }
  console.log("\nNothing past the retention window still holds personal data.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
