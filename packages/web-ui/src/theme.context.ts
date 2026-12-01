import { createContext } from "react";
import type { AppearanceOptions } from "./appearance";

export const ThemeOptionsContext = createContext<AppearanceOptions>({});
