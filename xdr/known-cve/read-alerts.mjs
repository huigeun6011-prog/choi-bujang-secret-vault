import { printAlertsIfMain, readAlerts as readFixture } from '../lib.mjs';

export const readAlerts = () => readFixture('known-cve');

await printAlertsIfMain(import.meta.url, 'known-cve');
