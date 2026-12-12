import {
  type ExcursionDatesInput,
  type ExcursionTour,
  type ExcursionTourInput,
  ExcursionTourSchema,
  type ExcursionToursResponse,
  ExcursionToursResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The agency's excursion tours of the «AI» section (stage 10, part 97; the API is in the same part):
 * the managers and the administrators keep them. Every tour comes in one list (a handful).
 */

const tourPath = (id: string) => `/excursion-tours/${encodeURIComponent(id)}`;

export function listExcursionTours(signal?: AbortSignal): Promise<ExcursionToursResponse> {
  return apiRequest('/excursion-tours', { schema: ExcursionToursResponseSchema, signal });
}

export function getExcursionTour(id: string, signal?: AbortSignal): Promise<ExcursionTour> {
  return apiRequest(tourPath(id), { schema: ExcursionTourSchema, signal });
}

export function createExcursionTour(tour: ExcursionTourInput): Promise<ExcursionTour> {
  return apiRequest('/excursion-tours', {
    method: 'POST',
    body: tour,
    schema: ExcursionTourSchema,
  });
}

export function updateExcursionTour(id: string, tour: ExcursionTourInput): Promise<ExcursionTour> {
  return apiRequest(tourPath(id), { method: 'PUT', body: tour, schema: ExcursionTourSchema });
}

export function deleteExcursionTour(id: string): Promise<void> {
  return apiRequest(tourPath(id), { method: 'DELETE' });
}

export function setExcursionDates(id: string, dates: ExcursionDatesInput): Promise<ExcursionTour> {
  return apiRequest(`${tourPath(id)}/dates`, {
    method: 'PUT',
    body: dates,
    schema: ExcursionTourSchema,
  });
}

export function deleteExcursionDate(id: string, day: string): Promise<ExcursionTour> {
  return apiRequest(`${tourPath(id)}/dates/${encodeURIComponent(day)}`, {
    method: 'DELETE',
    schema: ExcursionTourSchema,
  });
}

/** A tour as the API takes it back. */
export function inputOf(tour: ExcursionTour): ExcursionTourInput {
  return {
    name: tour.name,
    country: tour.country,
    route: tour.route,
    departureCity: tour.departureCity,
    nights: tour.nights,
    includes: tour.includes,
    arrivalFee: tour.arrivalFee,
    singleFee: tour.singleFee,
    program: tour.program,
    partner: tour.partner,
    note: tour.note,
    active: tour.active,
  };
}
