export { CleanMailClient } from './client.js';
export type { CleanMailOptions, RequestOptions, Ok, Body, Auth } from './client.js';
export { CleanMailError } from './errors.js';
export type { components, operations, paths } from './types.js';

import type { components } from './types.js';

/** The verification result, as documented by the published OpenAPI description. */
export type VerifyResult = components['schemas']['VerifyResult'];

/** The API error body, as documented by the published OpenAPI description. */
export type ApiError = components['schemas']['Error'];

export { SDK_VERSION } from './version.js';
