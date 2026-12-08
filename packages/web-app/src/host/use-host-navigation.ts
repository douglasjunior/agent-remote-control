import { useEffect } from 'react';
import { useNavigate } from 'react-router';

import { useHost } from './host-context.js';


/** Shows the path the app asks for (a clicked notification) through the router; a browser page has no such request. */
export function useHostNavigation(): void {
  const navigate = useNavigate();
  const { requests } = useHost();

  useEffect(() => requests?.onNavigate(path => void navigate(path)), [requests, navigate]);
}
