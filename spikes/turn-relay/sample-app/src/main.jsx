import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { formatDistanceToNow, addDays } from 'date-fns';
import { Home, Settings, User, Bell, Search, Plus, Trash2, Check } from 'lucide-react';
import { create } from 'zustand';
import './styles.css';

const useStore = create(set => ({ items: ['One', 'Two'], add: t => set(s => ({ items: [...s.items, t] })) }));

function HomePage() {
  const { items, add } = useStore();
  return (<div><h1><Home /> Home</h1><ul>{items.map(i => <li key={i}><Check /> {i}</li>)}</ul>
    <button onClick={() => add('x' + items.length)}><Plus /> add</button>
    <p>Due {formatDistanceToNow(addDays(new Date(), 3))}</p></div>);
}
const Other = ({ icon }) => <h1>{icon}</h1>;
function App() {
  return (<BrowserRouter><nav><Link to="/"><Home /></Link><Link to="/s"><Settings /></Link><Link to="/u"><User /></Link>
    <Bell /><Search /><Trash2 /></nav>
    <Routes><Route path="/" element={<HomePage />} /><Route path="/s" element={<Other icon="settings" />} />
    <Route path="/u" element={<Other icon="user" />} /></Routes></BrowserRouter>);
}
createRoot(document.getElementById('root')).render(<App />);
