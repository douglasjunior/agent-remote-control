import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function AboutPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>About</CardTitle>
        <CardDescription>Describe your project here.</CardDescription>
      </CardHeader>
      <CardContent>
        <p>Edit src/pages/about-page.tsx to change this page.</p>
      </CardContent>
    </Card>
  );
}
