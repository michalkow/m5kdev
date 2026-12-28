import { usePostActions } from "./usePostActions";
import { usePostsList } from "./usePostsList";

export function usePostsRoute() {
  const list = usePostsList();
  const actions = usePostActions();

  return { ...list, ...actions };
}
