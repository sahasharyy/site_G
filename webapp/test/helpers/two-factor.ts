/**
 * Two-factor sign-in for the end-to-end suites. Their accounts are created
 * with a known secret, and each sign-in clears the "last used step" first: a
 * code is good once (src/lib/totp.ts), and a suite signs in several times
 * inside one half-minute.
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { codeForStep, stepAt } from "../../src/lib/totp";

export const E2E_TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

export async function freshCode(prisma: PrismaClient, username: string): Promise<string> {
  await prisma.adminUser.update({ where: { username }, data: { totpLastStep: null } });
  return codeForStep(E2E_TOTP_SECRET, stepAt());
}
