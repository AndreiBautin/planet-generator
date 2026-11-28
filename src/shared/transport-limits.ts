/** Fits a fully populated bounded World plus its command; protected by worker tests. */
export const MAX_REQUEST_BYTES = 1024 * 1024
/** Responses include the complete world and event messages, with extra headroom. */
export const MAX_RESPONSE_BYTES = 2 * MAX_REQUEST_BYTES
