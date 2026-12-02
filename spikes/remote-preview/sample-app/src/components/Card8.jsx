import { Card, CardContent, Typography } from '@mui/material';
import { format } from 'date-fns';
import { Star } from 'lucide-react';
export default function Card8({ n }) {
  return <Card sx={{ m: 1 }}><CardContent><Typography variant="h6"><Star size={14}/> Card 8 #{n}</Typography><Typography>{format(new Date(2026, 0, 8), 'PPP')}</Typography></CardContent></Card>;
}
