import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4000);

const app = await createApp();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Mashhoor Jalebi POS server running at http://localhost:${PORT}`);
});
