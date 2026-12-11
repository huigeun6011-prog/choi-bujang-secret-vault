import { printAlertsIfMain, readAlerts as readFixture } from '../lib.mjs';

export const readAlerts = () => readFixture('persistence');

await printAlertsIfMain(import.meta.url, 'persistence');
