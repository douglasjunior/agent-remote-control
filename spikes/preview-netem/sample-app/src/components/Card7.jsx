import { Card, CardContent, Typography } from '@mui/material';
import { format } from 'date-fns';
import { Star } from 'lucide-react';
export default function Card7({ n }) {
  return <Card sx={{ m: 1 }}><CardContent><Typography variant="h6"><Star size={14}/> Card 7 #{n}</Typography><Typography>{format(new Date(2026, 0, 7), 'PPP')}</Typography></CardContent></Card>;
}
