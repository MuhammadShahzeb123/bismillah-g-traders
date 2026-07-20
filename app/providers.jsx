"use client";

import { FluentProvider, webLightTheme } from "@fluentui/react-components";

export default function Providers({ children }) {
  return <FluentProvider theme={webLightTheme}>{children}</FluentProvider>;
}
