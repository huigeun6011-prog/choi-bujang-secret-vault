import { printAlertsIfMain, readAlerts as readFixture } from '../lib.mjs';

export const readAlerts = () => readFixture('privilege');

await printAlertsIfMain(import.meta.url, 'privilege');
