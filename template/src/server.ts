import { createTool } from './app.tsx';

const { app } = createTool();

// Bun closes a connection quiet for 10 s; an action may take longer (the launcher waits up to 90 s for one).
Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  fetch(request, server) {
    server.timeout(request, 0);
    return app.fetch(request, server);
  },
});
