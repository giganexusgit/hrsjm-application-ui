import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';
import { Platform } from 'react-native';
import { authRequestInterceptor } from './interceptors/auth.interceptor';
import { setupRefreshInterceptor } from './interceptors/refresh.interceptor';
import { errorResponseInterceptor } from './interceptors/error.interceptor';
import { ApiResponse } from './api.types';
import { ApiError } from './api-error';
import { APP_CONFIG } from '../../app/config/app.config';

// Single source of truth for the environment base URL (see app.config.ts).
export const API_BASE_URL =
  Platform.OS === 'web' ? '/api/v1' : APP_CONFIG.apiBaseUrl;

/**
 * Invoked when the refresh interceptor exhausts the refresh token (expired /
 * revoked) and the session cannot be recovered. The app layer registers the
 * handler at startup (see AppProviders) to route the user back to login.
 */
let sessionExpiredHandler: (() => void) | null = null;
const inFlightGetRequests = new Map<string, Promise<ApiResponse<unknown>>>();
const rateLimitedGetUntil = new Map<string, number>();
let globalGetRateLimitUntil = 0;

export const setSessionExpiredHandler = (handler: (() => void) | null): void => {
  sessionExpiredHandler = handler;
};

const createApiClient = (baseURL: string = API_BASE_URL): AxiosInstance => {
  const instance = axios.create({
    baseURL,
    timeout: APP_CONFIG.requestTimeoutMs,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  });

  // 1. Request Interceptors
  instance.interceptors.request.use(authRequestInterceptor, error => Promise.reject(error));

  // 2. Token Refresh Interceptor (registered before error normalizer)
  setupRefreshInterceptor(instance, baseURL, () => sessionExpiredHandler?.());

  // 3. Error Normalization Interceptor
  instance.interceptors.response.use(
    (response: AxiosResponse) => response,
    errorResponseInterceptor
  );

  return instance;
};

export const axiosInstance = createApiClient();

/**
 * Standard typed HTTP client methods wrapper
 */
export const apiClient = {
  get: async <T>(url: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> => {
    const paramsKey =
      config?.params === undefined
        ? ''
        : JSON.stringify(config.params, Object.keys(config.params).sort());
    const requestKey = `${url}?${paramsKey}`;
    if (Date.now() < globalGetRateLimitUntil) {
      throw new ApiError(
        'Too many requests. Please wait before trying again.',
        429
      );
    }
    const blockedUntil = rateLimitedGetUntil.get(requestKey) ?? 0;
    if (Date.now() < blockedUntil) {
      throw new ApiError(
        'Too many requests. Please wait before trying again.',
        429
      );
    }
    const existing = inFlightGetRequests.get(requestKey) as Promise<ApiResponse<T>> | undefined;
    if (existing) {
      return existing;
    }

    const request = axiosInstance
      .get<ApiResponse<T>>(url, config)
      .then(response => response.data)
      .catch(error => {
        if (error?.statusCode === 429) {
          const cooldownUntil = Date.now() + 60_000;
          rateLimitedGetUntil.set(requestKey, cooldownUntil);
          globalGetRateLimitUntil = cooldownUntil;
        }
        throw error;
      })
      .finally(() => {
        inFlightGetRequests.delete(requestKey);
      });
    inFlightGetRequests.set(requestKey, request);
    return request;
  },

  post: async <T>(
    url: string,
    data?: any,
    config?: AxiosRequestConfig
  ): Promise<ApiResponse<T>> => {
    const response = await axiosInstance.post<ApiResponse<T>>(url, data, config);
    return response.data;
  },

  put: async <T>(
    url: string,
    data?: any,
    config?: AxiosRequestConfig
  ): Promise<ApiResponse<T>> => {
    const response = await axiosInstance.put<ApiResponse<T>>(url, data, config);
    return response.data;
  },

  patch: async <T>(
    url: string,
    data?: any,
    config?: AxiosRequestConfig
  ): Promise<ApiResponse<T>> => {
    const response = await axiosInstance.patch<ApiResponse<T>>(url, data, config);
    return response.data;
  },

  delete: async <T>(url: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> => {
    const response = await axiosInstance.delete<ApiResponse<T>>(url, config);
    return response.data;
  },
};

export const api = apiClient;

export const unwrap = <T>(res: ApiResponse<T> | T): T => {
  if (res && typeof res === 'object' && 'data' in (res as any) && (res as any).success !== undefined) {
    return (res as any).data;
  }
  return res as T;
};

export const getApiErrorMessage = (
  error: unknown,
  defaultMsg: string = 'An error occurred'
): string => {
  if (error && typeof error === 'object') {
    if ('message' in error && typeof (error as any).message === 'string') {
      return (error as any).message;
    }
  }
  return defaultMsg;
};

export const authEvents = {
  onSessionExpired: (cb: () => void) => setSessionExpiredHandler(cb),
};

export default apiClient;