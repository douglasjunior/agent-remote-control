import { Route, Routes } from 'react-router';

import { AppLayout } from '@/components/app-layout';
import { AboutPage } from '@/pages/about-page';
import { HomePage } from '@/pages/home-page';

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="about" element={<AboutPage />} />
      </Route>
    </Routes>
  );
}
