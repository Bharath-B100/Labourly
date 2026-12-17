import { createContext, useContext } from 'react';

/** True when the current screen is framed by the desktop WebAppShell. */
export const WebShellActiveContext = createContext(false);

export function useWebShellActive(): boolean {
  return useContext(WebShellActiveContext);
}
