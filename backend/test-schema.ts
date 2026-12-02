import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function testSchemaChanges() {
  console.log("--- Testing Schema Changes ---");

  // 1. Test Session Creation
  const user = await prisma.user.findFirst();
  if (!user) {
    console.log("No user found to test session creation. Skipping.");
    return;
  }

  const session = await prisma.session.create({
    data: {
      userId: user.id,
      refreshToken: "test-refresh-token-" + Date.now(),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60),
    }
  });
  console.log("Session created:", session.id);

  // 2. Test OTP Code Creation
  const otp = await prisma.otpCode.create({
    data: {
      phone: "9999999999",
      code: "123456",
      expiresAt: new Date(Date.now() + 1000 * 60 * 10),
      userId: user.id
    }
  });
  console.log("OTP record created:", otp.id);

  console.log("--- Schema Tests Passed ---");
}

testSchemaChanges()
  .catch(e => console.error(e))
  .finally(() => prisma.$disconnect());
