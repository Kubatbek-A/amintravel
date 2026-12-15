import { DealErrorCode } from '@amin/contracts';
import { HttpException, HttpStatus } from '@nestjs/common';

const REFUSALS = {
  missing: [HttpStatus.NOT_FOUND, DealErrorCode.notFound, 'No such deal'],
  conversation_missing: [
    HttpStatus.NOT_FOUND,
    DealErrorCode.conversationNotFound,
    'No such conversation',
  ],
  customer_missing: [HttpStatus.NOT_FOUND, DealErrorCode.customerNotFound, 'No such customer'],
  open_exists: [HttpStatus.CONFLICT, DealErrorCode.openExists, 'The customer has an open deal'],
  closed: [HttpStatus.CONFLICT, DealErrorCode.closed, 'The deal is closed'],
  not_closed: [HttpStatus.CONFLICT, DealErrorCode.notClosed, 'The deal is open'],
  merged: [
    HttpStatus.CONFLICT,
    DealErrorCode.merged,
    'The deal closed in a merge of its customers',
  ],
  not_customer: [
    HttpStatus.CONFLICT,
    DealErrorCode.notCustomer,
    'The contact is marked as not a customer',
  ],
  customer_erased: [
    HttpStatus.CONFLICT,
    DealErrorCode.customerErased,
    "The customer's data were erased",
  ],
  paid_confirm_required: [
    HttpStatus.CONFLICT,
    DealErrorCode.paidConfirmRequired,
    'The deal has money on it',
  ],
  lost_reason_required: [
    HttpStatus.CONFLICT,
    DealErrorCode.lostReasonRequired,
    'The deal closes: a reason is needed',
  ],
  manager_unknown: [HttpStatus.BAD_REQUEST, DealErrorCode.managerUnknown, 'No such active manager'],
  dates_inverted: [
    HttpStatus.BAD_REQUEST,
    DealErrorCode.datesInverted,
    'The trip ends before it starts',
  ],
  note_missing: [HttpStatus.NOT_FOUND, DealErrorCode.noteNotFound, 'No such note'],
  note_forbidden: [
    HttpStatus.FORBIDDEN,
    DealErrorCode.noteForbidden,
    'Only its author or an administrator',
  ],
} as const;

export type DealRefusal = keyof typeof REFUSALS;

/** The error of a refused change of a deal or of its lead: the code tells the panel why. */
export function dealRefusal(reason: DealRefusal): HttpException {
  const [status, errorCode, message] = REFUSALS[reason];
  return new HttpException(message, status, { errorCode });
}
