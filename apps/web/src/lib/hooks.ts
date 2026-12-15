import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { api, ApiError, errorMessage, type Params } from "./api";
import { SESSION_KEY } from "./queryClient";
import type { SessionData } from "./types";
import { useToast } from "@/components/ui/toast";

/** GET `path` and cache it under `key` + params. */
export function useApiQuery<T>(
  key: QueryKey,
  path: string,
  params?: Params,
  /** `keepPrevious`: while new params load, keep showing what the old ones returned. */
  options: { enabled?: boolean; keepPrevious?: boolean } = {},
) {
  return useQuery<T>({
    queryKey: [...key, params ?? {}],
    queryFn: () => api.get<T>(path, params),
    enabled: options.enabled ?? true,
    ...(options.keepPrevious ? { placeholderData: keepPreviousData } : {}),
  });
}

/** GET a paginated list: `data` is { data: rows, meta: { page, per, total } }. */
export function useApiPage<T>(key: QueryKey, path: string, params?: Params, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: [...key, params ?? {}],
    queryFn: () => api.page<T>(path, params),
    enabled: options.enabled ?? true,
    placeholderData: (previous) => previous,
  });
}

interface MutationOptions<TInput, TOutput> {
  /** Toast shown on success. */
  success?: string;
  /** Forms show the error next to the fields and pass false here. */
  toastError?: boolean;
  onSuccess?: (data: TOutput, input: TInput) => void;
}

/**
 * A write to the API. On success every cached query is marked stale: almost
 * every number on screen (paid, outstanding, balances, the projection) is
 * derived from something else, so guessing which keys to refresh would be the
 * kind of cleverness that shows a wrong total.
 */
export function useApiMutation<TInput = void, TOutput = unknown>(
  mutationFn: (input: TInput) => Promise<TOutput>,
  options: MutationOptions<TInput, TOutput> = {},
) {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn,
    onSuccess: (data, input) => {
      void queryClient.invalidateQueries();
      if (options.success) toast.success(options.success);
      options.onSuccess?.(data, input);
    },
    onError: (error) => {
      if (options.toastError ?? true) toast.error(errorMessage(error));
    },
  });
}

/** The logged-in user and current wedding; `data` is null when logged out. */
export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: async (): Promise<SessionData | null> => {
      try {
        return await api.get<SessionData>("/session");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
  });
}

/** For pages under the app shell, where the session is known to exist. */
export function useCurrentSession(): SessionData {
  const { data } = useSession();
  if (!data) throw new Error("useCurrentSession used outside an authenticated route");
  return data;
}

/** Copies text and says so. The clipboard API only exists on HTTPS and localhost. */
export function useCopy() {
  const toast = useToast();
  return (text: string, done: string) => {
    const failed = () => toast.error("Não foi possível copiar. Selecionem o texto e copiem à mão.");
    if (!navigator.clipboard) return failed();
    navigator.clipboard.writeText(text).then(() => toast.success(done), failed);
  };
}
