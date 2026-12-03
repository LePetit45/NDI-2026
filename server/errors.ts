// Errors raised by the museum services. Their message is in French: it is shown to the AI (MCP, guide) or the site.

export type ServiceErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'visit_not_found'
  | 'visitor_offline'
  | 'too_many_visits'
  | 'too_many_streams';

const HTTP_STATUS: Record<ServiceErrorCode, number> = {
  invalid_input: 400,
  not_found: 404,
  visit_not_found: 404,
  visitor_offline: 409,
  too_many_visits: 429,
  too_many_streams: 429,
};

export class ServiceError extends Error {
  readonly code: ServiceErrorCode;
  constructor(code: ServiceErrorCode, message: string) {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
  }
  get status(): number {
    return HTTP_STATUS[this.code];
  }
}
