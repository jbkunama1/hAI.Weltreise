import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminPage } from './pages/AdminPage';
import { DatenschutzPage } from './pages/DatenschutzPage';
import { HostPage } from './pages/HostPage';
import { ImpressumPage } from './pages/ImpressumPage';
import { LandingPage } from './pages/LandingPage';
import { LocalGamePage } from './pages/LocalGamePage';
import { PlayPage } from './pages/PlayPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/host" element={<HostPage />} />
        <Route path="/play" element={<PlayPage />} />
        <Route path="/local" element={<LocalGamePage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/impressum" element={<ImpressumPage />} />
        <Route path="/datenschutz" element={<DatenschutzPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
