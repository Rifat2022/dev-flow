import { HttpContextToken } from '@angular/common/http';

/** Set on a request to skip the global error popup (the caller handles the error itself). */
export const SILENT = new HttpContextToken<boolean>(() => false);
