import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaClient } from '@prisma/client';
import { UPLOAD_ROOT, VaultService } from './vault.service';

async function recoverVaultFiles(dryRun: boolean) {
  const vault = new VaultService();
  const prisma = new PrismaClient();
  let migratedFiles = 0;
  let alreadyEncrypted = 0;

  if (fs.existsSync(UPLOAD_ROOT)) {
    const ownerDirs = await fs.promises.readdir(UPLOAD_ROOT, { withFileTypes: true });
    for (const dir of ownerDirs) {
      if (!dir.isDirectory()) continue;
      const ownerId = dir.name;
      const dirPath = path.join(UPLOAD_ROOT, ownerId);
      const files = await fs.promises.readdir(dirPath, { withFileTypes: true });
      for (const file of files) {
        if (!file.isFile()) continue;
        const fullPath = path.join(dirPath, file.name);
        const raw = await fs.promises.readFile(fullPath);
        if (vault.isPsenc1Encrypted(raw)) {
          alreadyEncrypted++;
          if (vault.getProvider() !== 'local' && !dryRun) {
            const plain = vault.decryptBuffer(raw);
            await vault.putEncryptedObject(ownerId, file.name, plain, 'application/octet-stream');
          }
          continue;
        }
        migratedFiles++;
        if (!dryRun) {
          await vault.putEncryptedObject(ownerId, file.name, raw, 'application/octet-stream');
          if (vault.getProvider() === 'local') {
            // Local file was overwritten with PSENC1 ciphertext by putEncryptedObject
          }
        }
      }
    }
  }

  const submissions = await prisma.kycSubmission.findMany({
    select: { id: true, userId: true, frontImageUrl: true, backImageUrl: true, selfieImageUrl: true, status: true },
  });

  const legacySubmissions = submissions.filter(
    (s) =>
      VaultService.isLegacyUrl(s.frontImageUrl) ||
      VaultService.isLegacyUrl(s.backImageUrl) ||
      VaultService.isLegacyUrl(s.selfieImageUrl),
  );

  await prisma.$disconnect();

  console.log(
    JSON.stringify(
      {
        dryRun,
        provider: vault.getProvider(),
        alreadyEncrypted,
        migratedPlaintextFiles: migratedFiles,
        legacyReuploadRequiredCount: legacySubmissions.length,
        legacySubmissionIds: legacySubmissions.map((s) => s.id),
      },
      null,
      2,
    ),
  );
}

if (require.main === module) {
  const dryRun = process.argv.includes('--dry-run');
  recoverVaultFiles(dryRun).catch((err) => {
    console.error('Vault recovery failed:', err);
    process.exit(1);
  });
}
