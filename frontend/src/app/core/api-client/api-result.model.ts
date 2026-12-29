export interface ApiEnvelope<T> {
  isSuccess: boolean;
  data?: T;
  errorCode?: string | null;
  message?: string | null;
}

export interface ApiResult<T> {
  success: boolean;
  data?: T;
  errorCode?: string;
  message?: string;
}

export interface PagedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function parseApiEnvelope<T>(env: ApiEnvelope<T> | null | undefined): ApiResult<T> {
  if (!env) {
    return { success: false, errorCode: 'EmptyResponse', message: 'Empty API response.' };
  }
  return {
    success: !!env.isSuccess,
    data: env.data,
    errorCode: env.errorCode ?? undefined,
    message: env.message ?? undefined
  };
}
