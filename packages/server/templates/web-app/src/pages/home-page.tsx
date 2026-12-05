import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function HomePage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Welcome</CardTitle>
        <CardDescription>
          This is your starting point. Edit src/pages/home-page.tsx to build the first screen of your app.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link to="/about">Learn more</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
