import { BadRequestException } from '@nestjs/common';

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const PHONE_E164_LIKE_RE = /^\+?[1-9]\d{8,14}$/;

/**
 * Strips control characters, trims whitespace, and enforces bounded string lengths.
 */
export function sanitizeText(
  value: unknown,
  fieldName: string,
  options: { required?: boolean; minLength?: number; maxLength?: number } = {},
): string {
  const { required = false, minLength = 1, maxLength = 500 } = options;
  if (value === undefined || value === null || value === '') {
    if (required) {
      throw new BadRequestException(`${fieldName} is required`);
    }
    return '';
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(`${fieldName} must be a string`);
  }
  const cleaned = value.replace(CONTROL_CHARS_RE, '').trim();
  if (!cleaned && required) {
    throw new BadRequestException(`${fieldName} is required`);
  }
  if (cleaned && cleaned.length < minLength) {
    throw new BadRequestException(`${fieldName} must be at least ${minLength} characters`);
  }
  if (cleaned.length > maxLength) {
    throw new BadRequestException(`${fieldName} must not exceed ${maxLength} characters`);
  }
  return cleaned;
}

/**
 * Normalizes and validates mobile numbers while rejecting non-numeric injections.
 */
export function sanitizePhone(value: unknown, fieldName = 'phone'): string {
  if (typeof value !== 'string') {
    throw new BadRequestException(`Valid ${fieldName} number is required`);
  }
  const compact = value.replace(CONTROL_CHARS_RE, '').replace(/[\s()-]+/g, '').trim();
  if (!PHONE_E164_LIKE_RE.test(compact)) {
    throw new BadRequestException('Valid phone number is required');
  }
  return compact;
}

/**
 * Validates and bounds an array of strings (e.g., worker skills, languages, review tags).
 */
export function sanitizeStringArray(
  value: unknown,
  fieldName: string,
  maxItems = 25,
  maxItemLength = 60,
): string[] {
  if (!Array.isArray(value)) {
    throw new BadRequestException(`${fieldName} must be an array of strings`);
  }
  if (value.length > maxItems) {
    throw new BadRequestException(`${fieldName} cannot contain more than ${maxItems} items`);
  }
  return value
    .map((item, idx) => sanitizeText(item, `${fieldName}[${idx}]`, { required: true, maxLength: maxItemLength }))
    .filter(Boolean);
}
