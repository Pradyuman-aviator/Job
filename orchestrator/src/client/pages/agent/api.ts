import { fetchApi } from "@client/api/core";
import {
  type QueryKey,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

const ROOT = "agent";

export function send<T = null>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  return fetchApi<T>(`/agent${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

export function useAgent<T>(path: string, refreshMs?: number) {
  return useQuery({
    queryKey: [ROOT, path] as QueryKey,
    queryFn: () => fetchApi<T>(`/agent${path}`),
    refetchInterval: refreshMs ?? false,
  });
