import { createTool } from './app.tsx';

const { app } = createTool();

export default { port: Number(process.env.PORT ?? 3000), fetch: app.fetch };
