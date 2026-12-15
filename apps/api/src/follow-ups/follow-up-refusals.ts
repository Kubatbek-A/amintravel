import { FollowUpErrorCode } from '@amin/contracts';
import { HttpException, HttpStatus } from '@nestjs/common';

const REFUSALS = {
  missing: [HttpStatus.NOT_FOUND, FollowUpErrorCode.notFound, 'No such follow-up'],
  customer_missing: [HttpStatus.NOT_FOUND, FollowUpErrorCode.customerNotFound, 'No such customer'],
  customer_erased: [
    HttpStatus.CONFLICT,
    FollowUpErrorCode.customerErased,
    "The customer's data were erased",
  ],
  not_customer: [
    HttpStatus.CONFLICT,
    FollowUpErrorCode.notCustomer,
    'The contact is marked as not a customer',
  ],
  done: [HttpStatus.CONFLICT, FollowUpErrorCode.done, 'The follow-up is done'],
  bad_day: [HttpStatus.BAD_REQUEST, FollowUpErrorCode.badDay, 'The day is past or too far'],
  manager_unknown: [
    HttpStatus.BAD_REQUEST,
    FollowUpErrorCode.managerUnknown,
    'No such active manager',
  ],
  forbidden: [HttpStatus.FORBIDDEN, FollowUpErrorCode.forbidden, "Another manager's follow-up"],
} as const;

export type FollowUpRefusal = keyof typeof REFUSALS;

/** The error of a refused change of a follow-up: the code tells the panel why. */
export function followUpRefusal(reason: FollowUpRefusal): HttpException {
  const [status, errorCode, message] = REFUSALS[reason];
  return new HttpException(message, status, { errorCode });
}

/** Whether a value is a refusal and not a result. */
export function isRefusal(value: unknown): value is FollowUpRefusal {
  return typeof value === 'string' && value in REFUSALS;
}
