import { printAlertsIfMain, readAlerts as readFixture } from '../lib.mjs';

export const readAlerts = () => readFixture('exfiltration');

await printAlertsIfMain(import.meta.url, 'exfiltration');
