/**
 * Reset an admin's two-factor sign-in from the server — for the owner who has
 * lost their phone and so cannot reach the panel's own reset.
 *
 *   docker compose run --rm migrate npm run admin:reset-2fa -- <username>
 *
 * The account sets up a new authenticator app at its next sign-in, and every
 * session it holds ends now. Anyone who can run this already controls the
 * server, so it is no way around the second factor.
 */
import { prisma } from "@/lib/db";
import { revokeAllSessions } from "@/lib/admin-session";

async function main(): Promise<void> {
  const username = (process.argv[2] ?? "").trim().toLowerCase();
  if (!username) throw new Error("Usage: npm run admin:reset-2fa -- <username>");

  const user = await prisma.adminUser.findUnique({ where: { username } });
  if (!user) throw new Error(`No admin account "${username}".`);

  await prisma.adminUser.update({
    where: { id: user.id },
    data: { totpSecret: null, totpPendingSecret: null, totpLastStep: null, totpEnabledAt: null },
  });
  const sessions = await revokeAllSessions(prisma, user.id);
  console.log(`✓ ${username}: two-factor reset, ${sessions} session(s) ended.`);
  console.log("  At the next sign-in the panel shows a QR code to set up the app again.");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
