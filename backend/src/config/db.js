import { PrismaClient } from '@prisma/client';
import { recordFirstPrismaConnect, trackFirstDbQuery } from '../utils/timing.js';

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
});

const rawConnect = prisma.$connect.bind(prisma);
prisma.$connect = () => recordFirstPrismaConnect(rawConnect);

const rawQueryRaw = prisma.$queryRaw.bind(prisma);
prisma.$queryRaw = (...args) => trackFirstDbQuery('$queryRaw', () => rawQueryRaw(...args));

export default prisma;
