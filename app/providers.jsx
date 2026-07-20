"use client";

import { FluentProvider, webLightTheme } from "@fluentui/react-components";

const storeTheme = {
  ...webLightTheme,
  colorBrandBackground: "#0d6b5d",
  colorBrandBackgroundHover: "#0a5a4f",
  colorBrandBackgroundPressed: "#084b43",
  colorBrandForeground1: "#0d6b5d",
  colorBrandForeground2: "#084b43",
  colorCompoundBrandForeground1: "#0d6b5d",
  colorCompoundBrandForeground1Hover: "#084b43",
  colorCompoundBrandStroke: "#0d6b5d",
};

export default function Providers({ children }) {
  return <FluentProvider theme={storeTheme}>{children}</FluentProvider>;
}
