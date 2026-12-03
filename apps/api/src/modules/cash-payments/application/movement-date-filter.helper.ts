import { BadRequestException } from '@nestjs/common';

export type MovementDateRange = {
  from?: Date;
  to?: Date;
};

const parseBoundary = (value: string | undefined, endOfDay: boolean): Date | undefined => {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? new Date(`${trimmed}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`)
    : new Date(trimmed);
  if (!Number.isFinite(date.getTime())) {
    throw new BadRequestException('Invalid date filter');
  }
  return date;
};

export function parseMovementDateRange(
  from?: string,
  to?: string,
): MovementDateRange | undefined {
  const parsedFrom = parseBoundary(from, false);
  const parsedTo = parseBoundary(to, true);
  if (parsedFrom && parsedTo && parsedFrom > parsedTo) {
    throw new BadRequestException('Invalid date range');
  }
  if (!parsedFrom && !parsedTo) return undefined;
  return { from: parsedFrom, to: parsedTo };
}
