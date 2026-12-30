"use client";

import { createContext, useContext } from "react";

/** The share link a visitor came through, so actions like commenting can prove they were let in. */
const ShareTokenContext = createContext<string | null>(null);
export const ShareTokenProvider = ShareTokenContext.Provider;
export const useShareToken = () => useContext(ShareTokenContext);
