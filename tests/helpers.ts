import path from 'node:path';

export const FIXTURES = path.join(import.meta.dirname, 'fixtures');
export const HOME = path.join(FIXTURES, 'home');
export const RA_ROOT = path.join(HOME, '.var/app/org.libretro.RetroArch/config/retroarch');
export const APP_FILES = path.join(FIXTURES, 'appfiles');
