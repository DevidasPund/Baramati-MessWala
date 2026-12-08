import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const functionsRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(functionsRoot, '..');
const backendSrc = path.join(repoRoot, 'backend', 'src');
const backendPrisma = path.join(repoRoot, 'backend', 'prisma', 'schema.prisma');
const targetBackendDir = path.join(functionsRoot, 'backend');
const targetSrc = path.join(targetBackendDir, 'src');
const targetPrismaDir = path.join(targetBackendDir, 'prisma');

if (!fs.existsSync(backendSrc)) {
  throw new Error(`Missing backend source directory at ${backendSrc}`);
}

fs.rmSync(targetBackendDir, { recursive: true, force: true });
fs.mkdirSync(targetPrismaDir, { recursive: true });
fs.cpSync(backendSrc, targetSrc, { recursive: true });
fs.copyFileSync(backendPrisma, path.join(targetPrismaDir, 'schema.prisma'));

console.log(`Synced backend/src and prisma/schema.prisma into ${targetBackendDir}`);
