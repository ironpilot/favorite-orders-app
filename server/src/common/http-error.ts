import { HttpException } from '@nestjs/common';

/** API error rendered as { error: message } with the given status. */
export class HttpError extends HttpException {
  constructor(status: number, message: string) {
    super(message, status);
  }
}
