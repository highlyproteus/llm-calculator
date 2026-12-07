// Applies the colour theme the visitor chose (src/components/ThemeMenu.tsx) before the page first paints.
try {
  const theme = localStorage.getItem("theme");
  if (theme) document.documentElement.dataset.theme = theme;
} catch {}
