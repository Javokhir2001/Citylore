export type NearbyQuery = {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  limit: number;
};

export class QueryValidationError extends Error {
  readonly field: string;
  readonly code = 'INVALID_QUERY';

  constructor(field: string) {
    super(`Invalid nearby-query field: ${field}`);
    this.name = 'QueryValidationError';
    this.field = field;
  }
}

const limits = {
  latitude: [-90, 90],
  longitude: [-180, 180],
  radiusMeters: [1, 5000],
  limit: [1, 50],
} as const;

function decimal(field: keyof typeof limits, raw: unknown): number {
  if (typeof raw !== 'string' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) {
    throw new QueryValidationError(field);
  }
  const value = Number(raw);
  const [minimum, maximum] = limits[field];
  if (!Number.isFinite(value) || value < minimum || value > maximum ||
      ((field === 'radiusMeters' || field === 'limit') && !Number.isInteger(value))) {
    throw new QueryValidationError(field);
  }
  return value;
}

/** Transport-independent query parsing; no DB, framework or cloud imports. */
export function parseNearbyQuery(input: Record<string, unknown>): NearbyQuery {
  for (const field of Object.keys(input)) {
    if (!Object.hasOwn(limits, field)) throw new QueryValidationError(field);
  }
  return {
    latitude: decimal('latitude', input.latitude),
    longitude: decimal('longitude', input.longitude),
    radiusMeters: decimal('radiusMeters', input.radiusMeters === undefined ? '1000' : input.radiusMeters),
    limit: decimal('limit', input.limit === undefined ? '20' : input.limit),
  };
}
