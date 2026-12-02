import { useCallback, useEffect, useState } from 'react';
import { NavTab } from '../types';
import { getHashForTab, parseTabFromHash } from '../services/navigationService';

export function useNavigation(defaultTab: NavTab = 'dashboard') {
  const [currentTab, setCurrentTab] = useState<NavTab>(() => {
    if (typeof window === 'undefined') return defaultTab;
    return window.location.hash ? parseTabFromHash(window.location.hash) : defaultTab;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!window.location.hash) {
      window.history.replaceState(null, '', getHashForTab(currentTab));
    }

    const handleHashChange = () => {
      setCurrentTab(parseTabFromHash(window.location.hash));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [currentTab]);

  const navigate = useCallback((tab: NavTab) => {
    setCurrentTab(tab);
    const nextHash = getHashForTab(tab);
    if (typeof window !== 'undefined') {
      if (window.location.hash !== nextHash) {
        window.history.pushState(null, '', nextHash);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  return { currentTab, navigate };
}
