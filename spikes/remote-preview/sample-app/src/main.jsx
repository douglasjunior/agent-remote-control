import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import Home from './Home.jsx';
createRoot(document.getElementById('root')).render(
  <BrowserRouter><Routes><Route path="/" element={<Home />} /><Route path="/about" element={<div>about <Link to="/">home</Link></div>} /></Routes></BrowserRouter>);
