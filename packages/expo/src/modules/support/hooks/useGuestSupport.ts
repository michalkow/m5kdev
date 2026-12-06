import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Linking } from "react-native";
import {
  SupportController,
  type SupportOptions,
  type SupportViewState,
} from "../support.controller";

export function useGuestSupport(options: SupportOptions): {
  readonly controller: SupportController;
  readonly state: SupportViewState;
  readonly active: boolean;
} {
  const [controller] = useState(
    () =>
      new SupportController({
        ...options,
        openUrl: options.openUrl ?? ((url) => Linking.openURL(url)),
      })
  );
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const active = (options.active ?? true) && foreground;
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.snapshot,
    controller.snapshot
  );
  useEffect(() => {
    void controller.start();
    return () => controller.dispose();
  }, [controller]);
  useEffect(() => {
    controller.update({ ...options, openUrl: options.openUrl ?? ((url) => Linking.openURL(url)) });
    controller.setActive(active);
  }, [controller, options, active]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) =>
      setForeground(status === "active")
    );
    return () => subscription.remove();
  }, []);
  return { controller, state, active };
}
