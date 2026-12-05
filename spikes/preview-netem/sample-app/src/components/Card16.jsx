import { Card, CardContent, Typography } from '@mui/material';
import { format } from 'date-fns';
import { Star } from 'lucide-react';
export default function Card16({ n }) {
  return <Card sx={{ m: 1 }}><CardContent><Typography variant="h6"><Star size={14}/> Card 16 #{n}</Typography><Typography>{format(new Date(2026, 0, 16), 'PPP')}</Typography></CardContent></Card>;
}
