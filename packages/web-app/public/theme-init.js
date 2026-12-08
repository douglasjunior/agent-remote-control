/* global matchMedia, document */
try {
  const theme = localStorage.getItem('arc.theme');
  if (theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  }
} catch {
  // Blocked storage leaves the default theme.
}
