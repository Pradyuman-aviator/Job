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
}

/** Runs one change, says what happened, and refreshes every agent screen. */
export function useAct<Input = void, Result = unknown>(
  work: (input: Input) => Promise<Result>,
  done?: string | ((result: Result, input: Input) => string | null),
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: work,
    onSuccess: async (result, input) => {
      await client.invalidateQueries({ queryKey: [ROOT] });
      const message = typeof done === "function" ? done(result, input) : done;
      if (message) toast.success(message);
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "That did not work");
    },
  });
}

export async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Your browser blocked copying. Select the text instead.");
  }
}
