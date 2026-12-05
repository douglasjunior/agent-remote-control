import { useEffect } from 'react';
import { useNavigate } from 'react-router';

import { desktopApi } from './desktop-app.js';


/** In the desktop app, shows the path the main process asks for (a clicked notification) through the router. */
export function useDesktopNavigation(): void {
  const navigate = useNavigate();

  useEffect(() => desktopApi()?.onNavigate(path => void navigate(path)), [navigate]);
}
