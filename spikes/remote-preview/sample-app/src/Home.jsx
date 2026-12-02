import { useEffect } from 'react';
import { Button, Container } from '@mui/material';
import { Link } from 'react-router-dom';
import cards from './cards.js';
import { useStore } from './store.js';
export default function Home() {
  const n = useStore((s) => s.n); const inc = useStore((s) => s.inc);
  useEffect(() => { document.getElementById('root').dataset.ready = '1'; window.__ready = performance.now(); parent.postMessage({ arcMarker: 'ready', epoch: performance.timeOrigin + performance.now() }, '*'); }, []);
  return <Container><h1 id="hmr-text">HMR-VERSION-0</h1><Button variant="contained" onClick={inc}>Clicked {n}</Button> <Link to="/about">about</Link>
    {cards.map((C, i) => <C key={i} n={n} />)}</Container>;
}
