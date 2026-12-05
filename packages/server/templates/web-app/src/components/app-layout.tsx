import { NavLink, Outlet } from 'react-router';

import { buttonVariants } from '@/components/ui/button';

const navigation = [
  { to: '/', label: 'Home' },
  { to: '/about', label: 'About' },
];

export function AppLayout() {
  return (
    <div className="min-h-screen">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <span className="font-semibold">Web App</span>
          <nav className="flex gap-1">
            {navigation.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                end
                className={({ isActive }) => buttonVariants({ variant: isActive ? 'secondary' : 'ghost', size: 'sm' })}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
