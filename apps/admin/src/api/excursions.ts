import {
  type ExcursionDatesInput,
  type ExcursionPosterInput,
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

/** A new poster of a tour (stage 10, part 99); the tour as it is then. */
export function createExcursionPoster(
  id: string,
  poster: ExcursionPosterInput,
): Promise<ExcursionTour> {
  return apiRequest(`${tourPath(id)}/posters`, {
    method: 'POST',
    body: poster,
    schema: ExcursionTourSchema,
  });
}

export function updateExcursionPoster(
  id: string,
  posterId: string,
  poster: ExcursionPosterInput,
): Promise<ExcursionTour> {
  return apiRequest(`${tourPath(id)}/posters/${encodeURIComponent(posterId)}`, {
    method: 'PUT',
    body: poster,
    schema: ExcursionTourSchema,
  });
}

export function deleteExcursionPoster(id: string, posterId: string): Promise<ExcursionTour> {
  return apiRequest(`${tourPath(id)}/posters/${encodeURIComponent(posterId)}`, {
    method: 'DELETE',
    schema: ExcursionTourSchema,
  });
}

/** A photo of a poster, sent as it is; its name in the address. */
export function uploadPosterPhoto(
  id: string,
  posterId: string,
  file: File,
): Promise<ExcursionTour> {
  return apiRequest(
    `${tourPath(id)}/posters/${encodeURIComponent(posterId)}/photos?name=${encodeURIComponent(file.name)}`,
    { method: 'POST', body: file, schema: ExcursionTourSchema },
  );
}

/** The PDF of the program of a tour, sent as it is; it replaces the one before. */
export function uploadExcursionProgram(id: string, file: File): Promise<ExcursionTour> {
  return apiRequest(`${tourPath(id)}/program?name=${encodeURIComponent(file.name)}`, {
    method: 'PUT',
    body: file,
    schema: ExcursionTourSchema,
  });
}

/** Deletes a photo of a poster or the PDF of the program. */
export function deleteExcursionFile(id: string, fileId: string): Promise<ExcursionTour> {
  return apiRequest(`${tourPath(id)}/files/${encodeURIComponent(fileId)}`, {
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
    facts: tour.facts,
    active: tour.active,
  };
}
